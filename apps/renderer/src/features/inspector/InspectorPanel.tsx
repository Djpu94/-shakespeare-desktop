import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  MAX_DOCUMENT_SYNOPSIS_LENGTH,
  type BinderNode,
  type DocumentLabelColor,
  type DocumentStatus,
  type RichTextDocument,
} from "@shakespeare/shared";
import type { AutosaveState } from "../editor/autosave-controller.js";
import type { EditorCommand } from "../editor/editor-commands.js";
import { EDITOR_STATUS_LABELS } from "../editor/editor-status.js";
import { EditorToolbar } from "../editor/EditorToolbar.js";
import {
  INSPECTOR_TAB_IDS,
  INSPECTOR_DEFAULT_WIDTH,
  INSPECTOR_MAX_WIDTH,
  INSPECTOR_MIN_WIDTH,
  clampInspectorWidth,
  getNextInspectorTab,
  resizeInspectorWidthByKey,
  type InspectorTabId,
} from "./inspector-layout.js";
import {
  RichTextEditor,
  type RichTextEditorHandle,
} from "../editor/RichTextEditor.js";
import {
  EMPTY_FORMATTING_STATE,
  areFormattingStatesEqual,
  type EditorFormattingState,
} from "../editor/rich-text-dom.js";
import {
  DOCUMENT_LABEL_COLOR_OPTIONS,
  DOCUMENT_STATUS_OPTIONS,
  notesToDocument,
  type DocumentMetadataDraft,
} from "./inspector-metadata.js";
import type { InspectorSessionSnapshot } from "./inspector-session.js";

const TAB_LABELS: Record<InspectorTabId, string> = {
  synopsis: "Sinopsis",
  metadata: "Metadatos",
  notes: "Notas",
  snapshots: "Snapshots",
};

export interface InspectorPanelProps {
  node: BinderNode;
  snapshot: InspectorSessionSnapshot;
  /** Rendered in the Snapshots tab; the panel stays unaware of snapshot data. */
  snapshots: ReactNode;
  zoom: number;
  narrow: boolean;
  width: number;
  onWidthChange(width: number): void;
  onClose(): void;
  onSynopsisChange(synopsis: string): void;
  onMetadataChange(patch: Partial<DocumentMetadataDraft>): void;
  onNotesChange(document: RichTextDocument): void;
  onRetry(): void;
}

export function InspectorPanel({
  node,
  snapshot,
  snapshots,
  zoom,
  narrow,
  width,
  onWidthChange,
  onClose,
  onSynopsisChange,
  onMetadataChange,
  onNotesChange,
  onRetry,
}: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<InspectorTabId>("synopsis");
  const resizeDrag = useResizeDrag(width, onWidthChange);
  const saveState: AutosaveState = snapshot.saveState;
  const errorMessage = snapshot.validationError ?? saveState.errorMessage;

  function selectTab(tab: InspectorTabId, focus: boolean): void {
    setActiveTab(tab);
    if (focus) {
      document.getElementById(`inspector-tab-${tab}`)?.focus();
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const next = getNextInspectorTab(activeTab, event.key);
    if (next === null) {
      return;
    }
    event.preventDefault();
    selectTab(next, true);
  }

  function handlePanelKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (narrow && event.key === "Escape") {
      event.stopPropagation();
      onClose();
    }
  }

  return (
    <>
      {narrow && (
        <button
          aria-label="Cerrar inspector"
          className="inspector-backdrop"
          onClick={onClose}
          type="button"
        />
      )}
      <aside
        aria-label="Inspector del documento"
        className={narrow ? "inspector inspector--overlay" : "inspector"}
        onKeyDown={handlePanelKeyDown}
        style={narrow ? undefined : { width }}
      >
        {!narrow && (
          <div
            aria-label="Redimensionar inspector"
            aria-orientation="vertical"
            aria-valuemax={INSPECTOR_MAX_WIDTH}
            aria-valuemin={INSPECTOR_MIN_WIDTH}
            aria-valuenow={width}
            className="inspector-resize-handle"
            onDoubleClick={() => onWidthChange(INSPECTOR_DEFAULT_WIDTH)}
            onKeyDown={(event) => {
              const next = resizeInspectorWidthByKey(
                width,
                event.key,
                event.shiftKey,
              );
              if (next !== null) {
                event.preventDefault();
                onWidthChange(next);
              }
            }}
            role="separator"
            tabIndex={0}
            {...resizeDrag}
          />
        )}

        <div className="inspector-header">
          <h2 className="inspector-title">Inspector</h2>
          <button
            aria-label="Cerrar inspector"
            className="secondary-button inspector-close"
            onClick={onClose}
            type="button"
          >
            Cerrar
          </button>
        </div>

        <div
          aria-label="Secciones del inspector"
          className="inspector-tabs"
          onKeyDown={handleTabKeyDown}
          role="tablist"
        >
          {INSPECTOR_TAB_IDS.map((tab) => (
            <button
              aria-controls={`inspector-panel-${tab}`}
              aria-selected={activeTab === tab}
              className="inspector-tab"
              id={`inspector-tab-${tab}`}
              key={tab}
              onClick={() => selectTab(tab, false)}
              role="tab"
              tabIndex={activeTab === tab ? 0 : -1}
              type="button"
            >
              {TAB_LABELS[tab]}
            </button>
          ))}
        </div>

        <div
          aria-labelledby={`inspector-tab-${activeTab}`}
          className="inspector-body"
          id={`inspector-panel-${activeTab}`}
          role="tabpanel"
        >
          {activeTab === "synopsis" && (
            <label className="inspector-field">
              <span>Sinopsis</span>
              <textarea
                maxLength={MAX_DOCUMENT_SYNOPSIS_LENGTH}
                onChange={(event) => onSynopsisChange(event.target.value)}
                rows={6}
                value={snapshot.draft.synopsis}
              />
            </label>
          )}

          {activeTab === "metadata" && (
            <div className="inspector-metadata">
              <label className="inspector-field">
                <span>Estado</span>
                <select
                  onChange={(event) =>
                    onMetadataChange({
                      status: event.target.value as DocumentStatus,
                    })
                  }
                  value={snapshot.draft.status}
                >
                  {DOCUMENT_STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="inspector-field">
                <span>Etiqueta</span>
                <select
                  onChange={(event) =>
                    onMetadataChange({
                      labelColor:
                        event.target.value === ""
                          ? null
                          : (event.target.value as DocumentLabelColor),
                    })
                  }
                  value={snapshot.draft.labelColor ?? ""}
                >
                  <option value="">Sin etiqueta</option>
                  {DOCUMENT_LABEL_COLOR_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {activeTab === "notes" && (
            <InspectorNotesTab
              key={node.id}
              nodeId={node.id}
              notes={snapshot.draft.notes}
              onChange={onNotesChange}
              title={node.title}
              zoom={zoom}
            />
          )}

          {activeTab === "snapshots" && snapshots}
        </div>

        {errorMessage !== null && (
          <div className="inspector-error" role="alert">
            <p>{errorMessage}</p>
            {saveState.status === "error" && (
              <button
                className="secondary-button"
                onClick={onRetry}
                type="button"
              >
                Reintentar
              </button>
            )}
          </div>
        )}

        <footer className="inspector-footer">
          <span
            aria-live="polite"
            className={`editor-save-status editor-save-status--${saveState.status}`}
            role="status"
          >
            {EDITOR_STATUS_LABELS[saveState.status]}
          </span>
        </footer>
      </aside>
    </>
  );
}

interface InspectorNotesTabProps {
  nodeId: string;
  notes: string | null;
  title: string;
  zoom: number;
  onChange(document: RichTextDocument): void;
}

/** Remounted per document (key={nodeId}) so the editor is seeded once from the draft. */
function InspectorNotesTab({
  nodeId,
  notes,
  title,
  zoom,
  onChange,
}: InspectorNotesTabProps) {
  const editorRef = useRef<RichTextEditorHandle>(null);
  const [initialDocument] = useState(() => notesToDocument(notes));
  const [formatting, setFormatting] = useState<EditorFormattingState>(
    EMPTY_FORMATTING_STATE,
  );
  const [contentError, setContentError] = useState<string | null>(null);
  const controlsId = `inspector-notes-${nodeId}`;

  function handleFormattingChange(next: EditorFormattingState): void {
    setFormatting((current) =>
      areFormattingStatesEqual(current, next) ? current : next,
    );
  }

  function handleCommand(command: EditorCommand): void {
    editorRef.current?.applyCommand(command);
  }

  return (
    <div className="inspector-notes">
      <EditorToolbar
        controlsId={controlsId}
        formatting={formatting}
        onCommand={handleCommand}
      />
      <div className="inspector-notes-editor" id={controlsId}>
        <RichTextEditor
          documentId={nodeId}
          initialCursor={null}
          initialDocument={initialDocument}
          onChange={(document) => {
            setContentError(null);
            onChange(document);
          }}
          onContentError={setContentError}
          onCursorChange={() => undefined}
          onFormattingChange={handleFormattingChange}
          ref={editorRef}
          title={title}
          zoom={zoom}
        />
      </div>
      {contentError !== null && (
        <p className="inspector-error" role="alert">
          {contentError}
        </p>
      )}
    </div>
  );
}

function useResizeDrag(width: number, onWidthChange: (width: number) => void) {
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  return {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = { startX: event.clientX, startWidth: width };
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      const drag = dragRef.current;
      if (drag === null) {
        return;
      }
      // The panel sits on the right, so dragging left widens it.
      onWidthChange(
        clampInspectorWidth(drag.startWidth + drag.startX - event.clientX),
      );
    },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      dragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    },
  };
}
