import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import type { BinderNode } from "@shakespeare/shared";
import type { EditorCursor } from "./cursor-position.js";
import { EditorCursorStore } from "./cursor-position.js";
import type { EditorApi } from "./editor-api.js";
import {
  getEditorShortcutHelp,
  type EditorCommand,
} from "./editor-commands.js";
import { InlineAlert } from "../../components/InlineAlert.js";
import { EditorToolbar } from "./EditorToolbar.js";
import {
  areFormattingStatesEqual,
  EMPTY_FORMATTING_STATE,
  type EditorFormattingState,
} from "./rich-text-dom.js";
import type { ScriveningsSegmentHandle } from "./ScriveningsSegmentEditor.js";
import { ScriveningsSegmentEditor } from "./ScriveningsSegmentEditor.js";
import { buildScriveningsPlan, type ScriveningsPlan } from "./scrivenings.js";

export interface ScriveningsHandle {
  flush(): Promise<boolean>;
  /** Explicit save (Ctrl+S): flushes every segment, then records explicit-save snapshots. */
  saveExplicitly(): Promise<boolean>;
  flushForClose(): boolean;
  hasPendingChanges(): boolean;
}

interface ScriveningsPaneProps {
  folder: BinderNode;
  nodes: BinderNode[];
  api: EditorApi;
  zoom: number;
  toolbarVisible: boolean;
  onToggleToolbar(): void;
  onNodeUpdated(node: BinderNode): void;
  onExplicitSave(nodeIds: string[]): Promise<void>;
  /** The segment the user last focused; it persists across section changes. */
  focusedNodeId: string | null;
  onFocusSegment(nodeId: string): void;
  onClose(): void;
}

function describePlanError(error: unknown): string {
  console.error(
    JSON.stringify({
      level: "error",
      event: "editor.scrivenings_plan_failed",
      errorName: error instanceof Error ? error.name : "UnknownError",
    }),
  );
  return "No se pudo abrir Scrivenings porque uno de los documentos no tiene un contenido válido. El contenido guardado no se ha modificado.";
}

/**
 * Combined view over a folder's documents. Each segment is connected to its
 * original `BinderNode` through its own autosave controller; there is no shared
 * text buffer that could leak edits into a neighbouring scene.
 */
export const ScriveningsPane = forwardRef<
  ScriveningsHandle,
  ScriveningsPaneProps
>(function ScriveningsPane(
  {
    folder,
    nodes,
    api,
    zoom,
    toolbarVisible,
    onToggleToolbar,
    onNodeUpdated,
    onExplicitSave,
    focusedNodeId,
    onFocusSegment,
    onClose,
  },
  ref,
) {
  const handlesRef = useRef(new Map<string, ScriveningsSegmentHandle>());
  const cursorStoreRef = useRef<EditorCursorStore>(new EditorCursorStore());
  const [formattingByNode, setFormattingByNode] = useState<
    Record<string, EditorFormattingState>
  >({});
  const shortcutsId = `scrivenings-shortcuts-${folder.id}`;
  const segmentsId = `scrivenings-segments-${folder.id}`;
  const formatting =
    (focusedNodeId !== null ? formattingByNode[focusedNodeId] : undefined) ??
    EMPTY_FORMATTING_STATE;

  const planResult = useMemo((): {
    plan: ScriveningsPlan | null;
    error: string | null;
  } => {
    try {
      return {
        plan: buildScriveningsPlan(nodes, folder.id),
        error: null,
      };
    } catch (error) {
      return { plan: null, error: describePlanError(error) };
    }
  }, [nodes, folder.id]);

  useImperativeHandle(
    ref,
    () => ({
      async flush(): Promise<boolean> {
        const handles = [...handlesRef.current.values()];
        const results = await Promise.all(
          handles.map((handle) => handle.flush()),
        );
        return results.every(Boolean);
      },
      async saveExplicitly(): Promise<boolean> {
        const entries = [...handlesRef.current.entries()];
        const results = await Promise.all(
          entries.map(([, handle]) => handle.flush()),
        );
        const savedIds = entries
          .filter((_, index) => results[index])
          .map(([nodeId]) => nodeId);
        if (savedIds.length > 0) {
          await onExplicitSave(savedIds);
        }
        return results.every(Boolean);
      },
      flushForClose(): boolean {
        let succeeded = true;
        for (const handle of handlesRef.current.values()) {
          if (!handle.flushForClose()) {
            succeeded = false;
          }
        }
        return succeeded;
      },
      hasPendingChanges(): boolean {
        return [...handlesRef.current.values()].some((handle) =>
          handle.hasPendingChanges(),
        );
      },
    }),
    [onExplicitSave],
  );

  function registerHandle(
    nodeId: string,
    handle: ScriveningsSegmentHandle | null,
  ): void {
    if (handle === null) {
      handlesRef.current.delete(nodeId);
    } else {
      handlesRef.current.set(nodeId, handle);
    }
  }

  function getCursor(nodeId: string): EditorCursor | null {
    return cursorStoreRef.current.get(nodeId);
  }

  function handleFormattingChange(
    nodeId: string,
    state: EditorFormattingState,
  ): void {
    setFormattingByNode((current) =>
      areFormattingStatesEqual(current[nodeId] ?? EMPTY_FORMATTING_STATE, state)
        ? current
        : { ...current, [nodeId]: state },
    );
  }

  function handleCommand(command: EditorCommand): void {
    if (focusedNodeId !== null) {
      handlesRef.current.get(focusedNodeId)?.applyCommand(command);
    }
  }

  const plan = planResult.plan;

  // Keeps the Inspector pointed at a visible segment, defaulting to the first one.
  useEffect(() => {
    if (plan === null) {
      return;
    }
    const first = plan.segments[0];
    if (first === undefined) {
      return;
    }
    if (plan.segments.some((segment) => segment.node.id === focusedNodeId)) {
      return;
    }
    onFocusSegment(first.node.id);
  }, [plan, focusedNodeId, onFocusSegment]);

  return (
    <section aria-labelledby="scrivenings-title" className="scrivenings">
      <div className="scrivenings-header">
        <div>
          <p className="eyebrow">Scrivenings</p>
          <h2 id="scrivenings-title">{folder.title}</h2>
          <p className="description">
            Los segmentos se editan por separado y cada cambio se guarda en su
            documento original del Binder.
          </p>
        </div>
        <div className="scrivenings-header-actions">
          <button
            aria-controls={segmentsId}
            aria-expanded={toolbarVisible}
            className="secondary-button"
            onClick={onToggleToolbar}
            type="button"
          >
            {toolbarVisible ? "Ocultar barra" : "Mostrar barra"}
          </button>
          <button className="secondary-button" onClick={onClose} type="button">
            Cerrar Scrivenings
          </button>
        </div>
      </div>

      <p className="editor-shortcuts" id={shortcutsId}>
        Atajos en cada segmento: {getEditorShortcutHelp()} · Ctrl+S guarda
        ahora.
      </p>

      {toolbarVisible && (
        <EditorToolbar
          controlsId={segmentsId}
          formatting={formatting}
          onCommand={handleCommand}
        />
      )}

      {planResult.error !== null && (
        <InlineAlert className="editor-error" message={planResult.error} />
      )}

      {plan !== null && (
        <>
          <p className="scrivenings-summary" role="status">
            {plan.segments.length === 1
              ? "1 documento"
              : `${plan.segments.length} documentos`}{" "}
            · {plan.characterCount} caracteres · límite de {plan.documentLimit}{" "}
            documentos
          </p>

          {plan.isTruncated && (
            <p className="scrivenings-notice">
              Se muestran {plan.segments.length} de {plan.totalDocuments}{" "}
              documentos. {plan.omittedDocuments}{" "}
              {plan.omittedDocuments === 1
                ? "documento quedó fuera"
                : "documentos quedaron fuera"}{" "}
              por los límites de {plan.documentLimit} documentos y{" "}
              {plan.characterLimit} caracteres.
            </p>
          )}

          {plan.segments.length === 0 ? (
            <p className="empty-state">
              Esta carpeta todavía no contiene documentos que puedan mostrarse
              juntos. Crea una escena o un documento para empezar.
            </p>
          ) : (
            <div className="scrivenings-segments" id={segmentsId}>
              {plan.segments.map((segment, index) => (
                <ScriveningsSegmentEditor
                  api={api}
                  describedBy={shortcutsId}
                  index={index}
                  initialCursor={getCursor(segment.node.id)}
                  key={segment.node.id}
                  onCursorChange={(cursor) =>
                    cursorStoreRef.current.set(segment.node.id, cursor)
                  }
                  onFocusSegment={onFocusSegment}
                  onFormattingChange={handleFormattingChange}
                  onNodeUpdated={onNodeUpdated}
                  registerHandle={registerHandle}
                  segment={segment}
                  zoom={zoom}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
});
