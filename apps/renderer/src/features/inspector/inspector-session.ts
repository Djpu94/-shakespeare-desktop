import type {
  BinderNode,
  RichTextDocument,
  ShakespeareApi,
} from "@shakespeare/shared";
import { unwrapIpcResult } from "../../lib/ipc-result.js";
import {
  AutosaveController,
  type AutosaveContent,
  type AutosaveState,
} from "../editor/autosave-controller.js";
import { describeEditorError } from "../editor/editor-api.js";
import {
  buildDocumentMetadata,
  documentToNotes,
  readDocumentMetadataDraft,
  validateDocumentMetadataDraft,
  type DocumentMetadataDraft,
  type NodeMetadata,
} from "./inspector-metadata.js";

export const INSPECTOR_SAVE_DEBOUNCE_MS = 500;

export interface InspectorSessionSnapshot {
  readonly nodeId: string | null;
  readonly draft: DocumentMetadataDraft;
  readonly validationError: string | null;
  readonly saveState: AutosaveState;
}

export interface InspectorSessionDependencies {
  api: Pick<ShakespeareApi, "updateBinderNode" | "flushBinderMetadata">;
  onNodeUpdated?(node: BinderNode): void;
  debounceMs?: number;
  scheduleTimeout?(handler: () => void, timeoutMs: number): unknown;
  cancelTimeout?(handle: unknown): void;
}

interface OpenDocument {
  readonly nodeId: string;
  readonly kind: BinderNode["kind"];
  /** Metadata from the last persisted node, including keys owned by other features. */
  baseMetadata: NodeMetadata;
}

const EMPTY_SAVE_STATE: AutosaveState = {
  documentId: null,
  status: "saved",
  errorMessage: null,
  hasPendingChanges: false,
};

/**
 * Framework-free state for the inspector. It keeps one document's metadata
 * draft, saves changes with a 500 ms debounce through the autosave engine, and
 * serializes document switches so a failed save never loses edits.
 */
export class InspectorMetadataSession {
  private document: OpenDocument | null = null;
  private draft: DocumentMetadataDraft = readDocumentMetadataDraft({});
  private validationError: string | null = null;
  private snapshot: InspectorSessionSnapshot = {
    nodeId: null,
    draft: this.draft,
    validationError: null,
    saveState: EMPTY_SAVE_STATE,
  };
  private readonly listeners = new Set<() => void>();
  private transitionChain: Promise<unknown> = Promise.resolve();
  private readonly controller: AutosaveController;

  constructor(private readonly dependencies: InspectorSessionDependencies) {
    const { debounceMs, scheduleTimeout, cancelTimeout } = dependencies;
    this.controller = new AutosaveController({
      debounceMs: debounceMs ?? INSPECTOR_SAVE_DEBOUNCE_MS,
      ...(scheduleTimeout && { scheduleTimeout }),
      ...(cancelTimeout && { cancelTimeout }),
      describeError: describeEditorError,
      save: (input) => this.save(input),
      saveSync: (input) => this.saveSync(input),
      onStateChange: () => this.publish(),
    });
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): InspectorSessionSnapshot => this.snapshot;

  /**
   * Shows the given node's metadata. Switching documents first persists the
   * current draft; if that fails, the current document stays open. Resolves to
   * false in that case.
   */
  open(node: BinderNode | null): Promise<boolean> {
    return this.enqueue(() => this.openInternal(node));
  }

  /** Applies a partial change to the open draft and schedules a debounced save. */
  updateDraft(patch: Partial<DocumentMetadataDraft>): void {
    const document = this.document;
    if (document === null) {
      return;
    }
    this.draft = { ...this.draft, ...patch };
    this.validationError = validateDocumentMetadataDraft(
      this.draft,
      document.kind,
    );
    if (this.validationError === null) {
      this.controller.update(JSON.stringify(this.draft));
    }
    this.publish();
  }

  updateNotes(document: RichTextDocument): void {
    this.updateDraft({ notes: documentToNotes(document) });
  }

  /** Persists pending changes now, for example when the user presses Retry. */
  flush(): Promise<boolean> {
    return this.enqueue(() => this.flushCurrent());
  }

  /** Synchronous last-resort save for `beforeunload`. Returns false if it could not persist. */
  flushForClose(): boolean {
    return this.controller.flushForClose();
  }

  private async openInternal(node: BinderNode | null): Promise<boolean> {
    if (node === null) {
      if (!(await this.flushCurrent())) {
        return false;
      }
      this.controller.close();
      this.document = null;
      this.setDraft(readDocumentMetadataDraft({}));
      return true;
    }

    if (this.document?.nodeId === node.id) {
      // Same document: refresh from the store only when nothing is unsaved,
      // so an echo of our own save cannot overwrite newer typing.
      if (!this.controller.hasPendingChanges()) {
        this.document.baseMetadata = node.metadata;
        this.setDraft(readDocumentMetadataDraft(node.metadata, node.kind));
      }
      return true;
    }

    if (!(await this.flushCurrent())) {
      return false;
    }

    const draft = readDocumentMetadataDraft(node.metadata, node.kind);
    this.document = {
      nodeId: node.id,
      kind: node.kind,
      baseMetadata: node.metadata,
    };
    this.controller.openDocument(node.id, JSON.stringify(draft));
    this.setDraft(draft);
    return true;
  }

  private flushCurrent(): Promise<boolean> {
    if (this.document === null) {
      return Promise.resolve(true);
    }
    return this.controller.flush();
  }

  private async save({ nodeId, content }: AutosaveContent): Promise<void> {
    const metadata = this.metadataForSave(nodeId, content);
    const updated = unwrapIpcResult(
      await this.dependencies.api.updateBinderNode({ nodeId, metadata }),
    );
    this.applySavedNode(updated);
  }

  private saveSync({ nodeId, content }: AutosaveContent): void {
    const metadata = this.metadataForSave(nodeId, content);
    const updated = unwrapIpcResult(
      this.dependencies.api.flushBinderMetadata({ nodeId, metadata }),
    );
    this.applySavedNode(updated);
  }

  private metadataForSave(nodeId: string, content: string): NodeMetadata {
    const document = this.document;
    if (document === null || document.nodeId !== nodeId) {
      throw new Error("Inspector save target is no longer open.");
    }
    return buildDocumentMetadata(
      document.baseMetadata,
      JSON.parse(content) as DocumentMetadataDraft,
    );
  }

  private applySavedNode(updated: BinderNode): void {
    if (this.document?.nodeId === updated.id) {
      this.document.baseMetadata = updated.metadata;
    }
    this.dependencies.onNodeUpdated?.(updated);
  }

  private setDraft(draft: DocumentMetadataDraft): void {
    this.draft = draft;
    this.validationError = null;
    this.publish();
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.transitionChain.then(operation);
    this.transitionChain = run.catch(() => undefined);
    return run;
  }

  private publish(): void {
    this.snapshot = {
      nodeId: this.document?.nodeId ?? null,
      draft: this.draft,
      validationError: this.validationError,
      saveState: this.controller.getState(),
    };
    for (const listener of this.listeners) {
      listener();
    }
  }
}
