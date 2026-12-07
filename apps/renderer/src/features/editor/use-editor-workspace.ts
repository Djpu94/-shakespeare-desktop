import { useEffect, useRef, useState } from "react";
import type { BinderNode, RichTextDocument } from "@shakespeare/shared";
import {
  RichTextContentError,
  parseRichTextContent,
  serializeRichTextContent,
} from "@shakespeare/shared";
import { unwrapIpcResult } from "../../lib/ipc-result.js";
import {
  AutosaveController,
  AutosaveStateError,
  type AutosaveState,
} from "./autosave-controller.js";
import { EditorCursorStore, type EditorCursor } from "./cursor-position.js";
import type { EditorApi } from "./editor-api.js";
import { describeEditorError } from "./editor-api.js";

export interface EditorWorkspaceOptions {
  api: EditorApi;
  onNodeUpdated(node: BinderNode): void;
}

export interface EditorWorkspace {
  readonly activeNodeId: string | null;
  readonly document: RichTextDocument | null;
  readonly autosave: AutosaveState;
  readonly contentError: string | null;
  readonly snapshotError: string | null;
  /** Increments whenever a snapshot is created or restored so lists can refresh. */
  readonly snapshotRevision: number;
  open(node: BinderNode | null): Promise<boolean>;
  close(): Promise<boolean>;
  discard(): void;
  update(document: RichTextDocument): void;
  /** Explicit user save (Ctrl+S, "Guardar ahora"); also records a snapshot. */
  saveNow(): Promise<boolean>;
  /** Records explicit-save snapshots for documents saved by another editor surface (scrivenings). */
  recordExplicitSnapshots(nodeIds: string[]): Promise<void>;
  /** Internal flush (autosave retry, visibility change); never records snapshots. */
  flushPending(): Promise<boolean>;
  retry(): Promise<boolean>;
  restoreSnapshot(snapshotId: string): Promise<boolean>;
  flushForClose(): boolean;
  hasPendingChanges(): boolean;
  getCursor(nodeId: string): EditorCursor | null;
  setCursor(nodeId: string, cursor: EditorCursor): void;
  reportContentError(message: string): void;
  clearContentError(): void;
}

type AutomaticSnapshotTrigger = "explicit-save" | "scene-close";

const SNAPSHOT_CREATE_ERROR =
  "No se pudo crear el snapshot de este documento. El contenido sí se guardó.";
const SNAPSHOT_RESTORE_ERROR =
  "No se pudo restaurar el snapshot. El documento no se ha modificado.";
const SNAPSHOT_RESTORE_BLOCKED =
  "Guarda los cambios pendientes antes de restaurar un snapshot.";

async function flushUntilStable(
  controller: AutosaveController,
): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (!(await controller.flush())) {
      return false;
    }
    if (!controller.hasPendingChanges()) {
      return true;
    }
  }
  return !controller.hasPendingChanges();
}

function describeLoadError(error: unknown): string {
  if (error instanceof RichTextContentError) {
    return error.code === "CONTENT_TOO_LARGE"
      ? "El documento es demasiado grande para abrirlo en el editor. El contenido guardado no se ha modificado."
      : "El contenido guardado de este documento no tiene un formato válido y no se abrió para evitar sobrescribirlo.";
  }

  console.error(
    JSON.stringify({
      level: "error",
      event: "editor.document_open_failed",
      errorName: error instanceof Error ? error.name : "UnknownError",
    }),
  );
  return "No se pudo abrir el documento. El contenido guardado no se ha modificado.";
}

function describeSerializationError(error: unknown): string {
  if (error instanceof RichTextContentError) {
    return error.code === "CONTENT_TOO_LARGE"
      ? "El texto supera el tamaño máximo que puede guardar el editor. Reduce su extensión antes de cambiar de documento o cerrar."
      : "El texto contiene una estructura que no se puede guardar. Reduce o revisa el contenido.";
  }

  console.error(
    JSON.stringify({
      level: "error",
      event: "editor.document_serialize_failed",
      errorName: error instanceof Error ? error.name : "UnknownError",
    }),
  );
  return "No se pudo preparar el documento para guardarlo. El texto sigue en el editor.";
}

/**
 * Owns the active editor document and its autosave engine. All document
 * transitions are serialised: a new document is opened only after the previous
 * pending save resolves, so writes can never be mixed between scenes.
 */
export function useEditorWorkspace({
  api,
  onNodeUpdated,
}: EditorWorkspaceOptions): EditorWorkspace {
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [document, setDocument] = useState<RichTextDocument | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [snapshotRevision, setSnapshotRevision] = useState(0);

  const apiRef = useRef(api);
  apiRef.current = api;
  const onNodeUpdatedRef = useRef(onNodeUpdated);
  onNodeUpdatedRef.current = onNodeUpdated;

  const cursorStoreRef = useRef(new EditorCursorStore());
  const transitionChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const unserializableChangesRef = useRef(false);
  const [autosave, setAutosave] = useState<AutosaveState>(() => ({
    documentId: null,
    status: "saved",
    errorMessage: null,
    hasPendingChanges: false,
  }));

  const controllerRef = useRef<AutosaveController | null>(null);
  const createController = (): AutosaveController =>
    new AutosaveController({
      save: async ({ nodeId, content }) => {
        const updated = unwrapIpcResult(
          await apiRef.current.updateBinderNode({ nodeId, content }),
        );
        onNodeUpdatedRef.current(updated);
      },
      saveSync: ({ nodeId, content }) => {
        const updated = unwrapIpcResult(
          apiRef.current.flushBinderContent({ nodeId, content }),
        );
        onNodeUpdatedRef.current(updated);
      },
      debounceMs: 800,
      describeError: describeEditorError,
      onStateChange: setAutosave,
    });
  if (controllerRef.current === null) {
    controllerRef.current = createController();
  }

  // StrictMode runs effects twice on mount. A disposed controller can't be
  // reused, so each mount gets a fresh one and the cleanup releases it.
  useEffect(() => {
    controllerRef.current ??= createController();
    return () => {
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, []);

  function enqueueTransition(
    operation: () => Promise<boolean>,
  ): Promise<boolean> {
    const run = transitionChainRef.current.then(operation, operation);
    transitionChainRef.current = run.then(
      () => true,
      () => false,
    );
    return run;
  }

  /** Never throws: a failed snapshot must not block the document transition. */
  async function recordAutomaticSnapshot(
    nodeId: string,
    trigger: AutomaticSnapshotTrigger,
  ): Promise<void> {
    try {
      const snapshot = unwrapIpcResult(
        await apiRef.current.createAutomaticDocumentSnapshot({
          nodeId,
          trigger,
        }),
      );
      setSnapshotError(null);
      if (snapshot !== null) {
        setSnapshotRevision((revision) => revision + 1);
      }
    } catch {
      setSnapshotError(SNAPSHOT_CREATE_ERROR);
    }
  }

  function openNode(node: BinderNode): Promise<boolean> {
    return enqueueTransition(async () => {
      const controller = controllerRef.current;
      if (controller === null) {
        return false;
      }
      if (unserializableChangesRef.current) {
        return false;
      }
      if (controller.getDocumentId() === node.id) {
        setContentError(null);
        return true;
      }

      let nextDocument: RichTextDocument;
      let serialized: string;
      try {
        nextDocument = parseRichTextContent(node.content);
        serialized = serializeRichTextContent(nextDocument);
      } catch (error) {
        setContentError(describeLoadError(error));
        return false;
      }

      const previousId = controller.getDocumentId();
      const flushed = await flushUntilStable(controller);
      if (!flushed || unserializableChangesRef.current) {
        // The previous document keeps its error state; do not switch.
        return false;
      }
      if (previousId !== null) {
        await recordAutomaticSnapshot(previousId, "scene-close");
      }

      try {
        controller.openDocument(node.id, serialized);
      } catch (error) {
        if (error instanceof AutosaveStateError) {
          return false;
        }
        throw error;
      }
      setActiveNodeId(node.id);
      setDocument(nextDocument);
      setContentError(null);
      return true;
    });
  }

  function closeDocument(): Promise<boolean> {
    return enqueueTransition(async () => {
      const controller = controllerRef.current;
      if (controller === null) {
        return true;
      }
      if (unserializableChangesRef.current) {
        return false;
      }
      const previousId = controller.getDocumentId();
      const flushed = await flushUntilStable(controller);
      if (!flushed || unserializableChangesRef.current) {
        return false;
      }
      if (previousId !== null) {
        await recordAutomaticSnapshot(previousId, "scene-close");
      }
      try {
        controller.close();
      } catch (error) {
        if (error instanceof AutosaveStateError) {
          return false;
        }
        throw error;
      }
      setActiveNodeId(null);
      setDocument(null);
      setContentError(null);
      return true;
    });
  }

  function discardDocument(): void {
    const controller = controllerRef.current;
    if (controller === null) {
      return;
    }
    unserializableChangesRef.current = false;
    controller.close({ discard: true });
    setActiveNodeId(null);
    setDocument(null);
    setContentError(null);
  }

  function updateDocument(nextDocument: RichTextDocument): void {
    const controller = controllerRef.current;
    if (controller === null) {
      return;
    }

    setDocument(nextDocument);
    try {
      const serialized = serializeRichTextContent(nextDocument);
      setContentError(null);
      unserializableChangesRef.current = false;
      controller.update(serialized);
    } catch (error) {
      unserializableChangesRef.current = true;
      setContentError(describeSerializationError(error));
    }
  }

  function reportContentError(message: string): void {
    unserializableChangesRef.current = true;
    setContentError(message);
  }

  async function flushDocument(): Promise<boolean> {
    const controller = controllerRef.current;
    if (controller === null) {
      return true;
    }
    return controller.flush();
  }

  async function saveExplicitly(): Promise<boolean> {
    const controller = controllerRef.current;
    if (controller === null) {
      return true;
    }
    const nodeId = controller.getDocumentId();
    if (!(await controller.flush())) {
      return false;
    }
    if (nodeId !== null) {
      await recordAutomaticSnapshot(nodeId, "explicit-save");
    }
    return true;
  }

  async function recordExplicitSnapshots(nodeIds: string[]): Promise<void> {
    for (const nodeId of nodeIds) {
      await recordAutomaticSnapshot(nodeId, "explicit-save");
    }
  }

  function restoreSnapshot(snapshotId: string): Promise<boolean> {
    return enqueueTransition(async () => {
      const controller = controllerRef.current;
      if (controller === null || unserializableChangesRef.current) {
        setSnapshotError(SNAPSHOT_RESTORE_BLOCKED);
        return false;
      }
      const flushed = await flushUntilStable(controller);
      if (!flushed || controller.hasPendingChanges()) {
        setSnapshotError(SNAPSHOT_RESTORE_BLOCKED);
        return false;
      }

      let restored: BinderNode;
      try {
        restored = unwrapIpcResult(
          await apiRef.current.restoreDocumentSnapshot(snapshotId),
        );
      } catch {
        setSnapshotError(SNAPSHOT_RESTORE_ERROR);
        return false;
      }
      onNodeUpdatedRef.current(restored);
      setSnapshotError(null);
      setSnapshotRevision((revision) => revision + 1);

      if (controller.getDocumentId() === restored.id) {
        // Reopen so the editor shows the restored content instead of the stale draft.
        controller.close();
        try {
          const restoredDocument = parseRichTextContent(restored.content);
          controller.openDocument(
            restored.id,
            serializeRichTextContent(restoredDocument),
          );
          setDocument(restoredDocument);
          setContentError(null);
        } catch (error) {
          setActiveNodeId(null);
          setDocument(null);
          setContentError(describeLoadError(error));
        }
      }
      return true;
    });
  }

  return {
    activeNodeId,
    document,
    autosave,
    contentError,
    snapshotError,
    snapshotRevision,
    open: async (node) => (node === null ? closeDocument() : openNode(node)),
    close: closeDocument,
    discard: discardDocument,
    update: updateDocument,
    saveNow: saveExplicitly,
    recordExplicitSnapshots,
    flushPending: flushDocument,
    retry: flushDocument,
    restoreSnapshot,
    flushForClose: () =>
      !unserializableChangesRef.current &&
      (controllerRef.current?.flushForClose() ?? true),
    hasPendingChanges: () =>
      unserializableChangesRef.current ||
      (controllerRef.current?.hasPendingChanges() ?? false),
    getCursor: (nodeId) => cursorStoreRef.current.get(nodeId),
    setCursor: (nodeId, cursor) => cursorStoreRef.current.set(nodeId, cursor),
    reportContentError,
    clearContentError: () => setContentError(null),
  };
}
