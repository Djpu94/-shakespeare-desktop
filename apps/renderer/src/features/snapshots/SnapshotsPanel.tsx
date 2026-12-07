import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  MAX_DOCUMENT_SNAPSHOTS_PER_NODE,
  parseRichTextContent,
  type DocumentSnapshotDetail,
  type DocumentSnapshotTrigger,
  type RichTextDocument,
} from "@shakespeare/shared";
import { renderRichTextDocument } from "../editor/rich-text-dom.js";
import { InlineAlert } from "../../components/InlineAlert.js";
import {
  useDocumentSnapshots,
  type SnapshotApi,
} from "./use-document-snapshots.js";

const TRIGGER_LABELS: Record<DocumentSnapshotTrigger, string> = {
  manual: "Manual",
  "explicit-save": "Guardado",
  "scene-close": "Cierre de escena",
  "pre-restore": "Antes de restaurar",
};

const PREVIEW_UNAVAILABLE =
  "El contenido de este snapshot no se puede mostrar.";

export interface SnapshotsPanelProps {
  api: SnapshotApi;
  nodeId: string;
  /** Changes whenever the editor creates or restores a snapshot, so the list reloads. */
  revision: number;
  snapshotError: string | null;
  onRestore(snapshotId: string): Promise<boolean>;
}

interface PreviewState {
  snapshotId: string;
  name: string;
  document: RichTextDocument | null;
}

export function SnapshotsPanel({
  api,
  nodeId,
  revision,
  snapshotError,
  onRestore,
}: SnapshotsPanelProps) {
  const history = useDocumentSnapshots({ api, nodeId, revision });
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [previewMessage, setPreviewMessage] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = previewRef.current;
    if (container === null) {
      return;
    }
    container.replaceChildren();
    if (preview?.document) {
      container.appendChild(renderRichTextDocument(preview.document));
    }
  }, [preview]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await history.createManual(name)) {
      setName("");
    }
  }

  async function openPreview(snapshotId: string, snapshotName: string) {
    setConfirmingId(null);
    const detail: DocumentSnapshotDetail | null =
      await history.loadDetail(snapshotId);
    if (detail === null) {
      return;
    }
    const content = parseDetailContent(detail);
    setPreviewMessage(content === null ? PREVIEW_UNAVAILABLE : null);
    setPreview({ snapshotId, name: snapshotName, document: content });
  }

  function closePreview() {
    setPreview(null);
    setPreviewMessage(null);
    setConfirmingId(null);
  }

  async function confirmRestore() {
    if (confirmingId === null) {
      return;
    }
    setRestoring(true);
    const restored = await onRestore(confirmingId);
    setRestoring(false);
    if (restored) {
      closePreview();
    }
  }

  const count = history.snapshots.length;
  const confirmingSnapshot = history.snapshots.find(
    (snapshot) => snapshot.id === confirmingId,
  );

  const panelError = history.errorMessage ?? snapshotError;

  return (
    <section aria-label="Historial de versiones" className="snapshots">
      <form className="snapshots-create" onSubmit={handleCreate}>
        <label className="inspector-field">
          <span>Nombre del snapshot</span>
          <input
            maxLength={200}
            onChange={(event) => setName(event.target.value)}
            type="text"
            value={name}
          />
        </label>
        <button
          className="secondary-button"
          disabled={name.trim().length === 0 || history.status === "loading"}
          type="submit"
        >
          Crear snapshot
        </button>
      </form>

      <p className="inspector-muted">
        {count} de {MAX_DOCUMENT_SNAPSHOTS_PER_NODE} snapshots. Al superar el
        límite se eliminan los más antiguos.
      </p>

      {history.status === "loading" && (
        <p className="inspector-muted">Cargando snapshots…</p>
      )}

      {history.status === "ready" && count === 0 && (
        <p className="inspector-muted">Todavía no hay snapshots.</p>
      )}

      {history.status === "ready" && count > 0 && (
        <ul aria-label="Snapshots" className="snapshot-list">
          {history.snapshots.map((snapshot) => (
            <li className="snapshot-item" key={snapshot.id}>
              <div className="snapshot-item-info">
                <span className="snapshot-item-name">{snapshot.name}</span>
                <span className="inspector-muted">
                  {TRIGGER_LABELS[snapshot.trigger]} ·{" "}
                  {new Date(snapshot.createdAt).toLocaleString("es")}
                </span>
              </div>
              <div className="snapshot-item-actions">
                <button
                  className="secondary-button"
                  onClick={() => void openPreview(snapshot.id, snapshot.name)}
                  type="button"
                >
                  Ver
                </button>
                <button
                  className="secondary-button"
                  onClick={() => setConfirmingId(snapshot.id)}
                  type="button"
                >
                  Restaurar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {confirmingSnapshot !== undefined && (
        <div
          aria-describedby="snapshot-restore-description"
          aria-label="Confirmar restauración"
          className="snapshot-confirm"
          role="alertdialog"
        >
          <p id="snapshot-restore-description">
            Se restaurará «{confirmingSnapshot.name}». Antes se guardará un
            snapshot de seguridad con el contenido actual.
          </p>
          <div className="snapshot-item-actions">
            <button
              className="secondary-button"
              disabled={restoring}
              onClick={() => setConfirmingId(null)}
              type="button"
            >
              Cancelar
            </button>
            <button
              className="secondary-button"
              disabled={restoring}
              onClick={() => void confirmRestore()}
              type="button"
            >
              Restaurar
            </button>
          </div>
        </div>
      )}

      {preview !== null && (
        <div className="snapshot-preview">
          <div className="snapshot-item-actions">
            <h3 className="inspector-muted">Vista previa: {preview.name}</h3>
            <button
              className="secondary-button"
              onClick={closePreview}
              type="button"
            >
              Cerrar vista previa
            </button>
          </div>
          {previewMessage !== null ? (
            <InlineAlert className="inspector-error" message={previewMessage} />
          ) : (
            <div
              aria-label={`Contenido del snapshot ${preview.name}`}
              aria-readonly="true"
              className="snapshot-preview-body"
              ref={previewRef}
              role="document"
            />
          )}
        </div>
      )}

      {panelError !== null && (
        <InlineAlert className="inspector-error" message={panelError} />
      )}
    </section>
  );
}

function parseDetailContent(
  detail: DocumentSnapshotDetail,
): RichTextDocument | null {
  try {
    return parseRichTextContent(detail.content);
  } catch {
    return null;
  }
}
