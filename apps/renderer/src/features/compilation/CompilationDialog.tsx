import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import {
  COMPILATION_FORMATS,
  type COMPILATION_PROGRESS_STAGES,
  type BinderNode,
  type CompilationFormat,
  type CompilationPreview,
  type CompilationProgress,
  type MarkdownLayout,
  type Project,
} from "@shakespeare/shared";
import { getErrorMessage, unwrapIpcResult } from "../../lib/ipc-result.js";
import {
  flattenBinderTree,
  selectAllNodeIds,
  toggleNodeWithDescendants,
} from "./compilation-selection.js";

const FORMAT_LABELS: Record<CompilationFormat, string> = {
  epub: "EPUB 3",
  pdf: "PDF",
  docx: "DOCX",
  markdown: "Markdown",
};

const STAGE_LABELS: Record<
  (typeof COMPILATION_PROGRESS_STAGES)[number],
  string
> = {
  preparing: "Preparando contenido",
  rendering: "Generando documento",
  packaging: "Empaquetando archivo",
  writing: "Guardando archivo",
  done: "Finalizando",
};

interface CompilationDialogProps {
  project: Project;
  nodes: BinderNode[];
  onClose: () => void;
}

interface ExportOutcome {
  readonly status: "saved" | "cancelled";
  readonly filePaths?: readonly string[];
}

export function CompilationDialog({
  project,
  nodes,
  onClose,
}: CompilationDialogProps) {
  const rows = useMemo(() => flattenBinderTree(nodes), [nodes]);
  const [selected, setSelected] = useState(() => selectAllNodeIds(nodes));
  const [format, setFormat] = useState<CompilationFormat>("epub");
  const [title, setTitle] = useState(project.name);
  const [author, setAuthor] = useState("");
  const [language, setLanguage] = useState("es");
  const [markdownLayout, setMarkdownLayout] =
    useState<MarkdownLayout>("single");
  const [preview, setPreview] = useState<CompilationPreview | null>(null);
  const [progress, setProgress] = useState<CompilationProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ExportOutcome | null>(null);
  const activeOperationId = useRef<string | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const previewRef = useRef<HTMLElement>(null);

  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  useEffect(() => {
    previewRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [preview]);

  useEffect(() => {
    return window.shakespeare.onCompilationProgress((next) => {
      if (next.operationId === activeOperationId.current) {
        setProgress(next);
      }
    });
  }, []);

  const selectedIds = useMemo(() => [...selected], [selected]);
  const canCompile = selectedIds.length > 0 && title.trim().length > 0 && !busy;
  const blockedReason =
    title.trim().length === 0
      ? "Escribe un título para poder exportar."
      : selectedIds.length === 0
        ? "Selecciona al menos un nodo para compilar."
        : null;
  const progressPercent =
    progress !== null && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  function handleOverlayKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && !busy) {
      event.preventDefault();
      onClose();
    }
  }

  function toggleNode(nodeId: string) {
    setSelected((current) => toggleNodeWithDescendants(nodes, current, nodeId));
    setPreview(null);
  }

  async function handlePreview() {
    setErrorMessage(null);
    try {
      setPreview(
        unwrapIpcResult(
          await window.shakespeare.previewCompilation({
            projectId: project.id,
            nodeIds: selectedIds,
          }),
        ),
      );
    } catch (error) {
      setPreview(null);
      setErrorMessage(getErrorMessage(error));
    }
  }

  async function handleExport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCompile) {
      return;
    }
    const operationId = crypto.randomUUID();
    activeOperationId.current = operationId;
    setBusy(true);
    setErrorMessage(null);
    setOutcome(null);
    setProgress(null);
    try {
      const result = unwrapIpcResult(
        await window.shakespeare.exportCompilation({
          projectId: project.id,
          nodeIds: selectedIds,
          format,
          markdownLayout,
          metadata: {
            title: title.trim(),
            author: author.trim(),
            language: language.trim(),
          },
          operationId,
        }),
      );
      setOutcome(
        result.status === "saved"
          ? { status: "saved", filePaths: result.filePaths }
          : { status: "cancelled" },
      );
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      activeOperationId.current = null;
      setBusy(false);
    }
  }

  return (
    <div
      className="compilation-dialog-overlay"
      onKeyDown={handleOverlayKeyDown}
    >
      <section
        ref={panelRef}
        className="compilation-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="compilation-title"
        aria-describedby="compilation-subtitle"
        aria-busy={busy}
        tabIndex={-1}
      >
        <header className="compilation-dialog__header">
          <div>
            <h2 id="compilation-title">Compilar manuscrito</h2>
            <p id="compilation-subtitle">{project.name}</p>
          </div>
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
            disabled={busy}
          >
            Cerrar
          </button>
        </header>

        <form className="compilation-dialog__form" onSubmit={handleExport}>
          <div className="compilation-dialog__body">
            <fieldset className="compilation-dialog__content">
              <legend>Contenido</legend>
              <div className="compilation-dialog__toolbar">
                <span>
                  {selectedIds.length} de {rows.length} nodos seleccionados
                </span>
                <div>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setSelected(selectAllNodeIds(nodes));
                      setPreview(null);
                    }}
                    disabled={busy}
                  >
                    Seleccionar todo
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setSelected(new Set());
                      setPreview(null);
                    }}
                    disabled={busy}
                  >
                    Ninguno
                  </button>
                </div>
              </div>
              <ul className="compilation-dialog__tree">
                {rows.map(({ node: row, depth }) => (
                  <li
                    key={row.id}
                    style={{ paddingLeft: `${depth * 1.25}rem` }}
                  >
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.has(row.id)}
                        onChange={() => toggleNode(row.id)}
                        disabled={busy}
                      />
                      <span>{row.title}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>

            <div className="compilation-dialog__settings">
              <fieldset>
                <legend>Formato</legend>
                <div className="compilation-dialog__field">
                  <label htmlFor="compilation-format">Formato de salida</label>
                  <select
                    id="compilation-format"
                    value={format}
                    onChange={(e) =>
                      setFormat(e.target.value as CompilationFormat)
                    }
                    disabled={busy}
                  >
                    {COMPILATION_FORMATS.map((value) => (
                      <option key={value} value={value}>
                        {FORMAT_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </div>
                {format === "markdown" && (
                  <div className="compilation-dialog__field">
                    <label htmlFor="compilation-markdown-layout">
                      Archivos
                    </label>
                    <select
                      id="compilation-markdown-layout"
                      value={markdownLayout}
                      onChange={(e) =>
                        setMarkdownLayout(e.target.value as MarkdownLayout)
                      }
                      disabled={busy}
                    >
                      <option value="single">Un archivo consolidado</option>
                      <option value="per-chapter">
                        Un archivo por capítulo
                      </option>
                    </select>
                  </div>
                )}
              </fieldset>

              <fieldset>
                <legend>Metadatos de publicación</legend>
                <div className="compilation-dialog__field">
                  <label htmlFor="compilation-title-input">Título</label>
                  <input
                    id="compilation-title-input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    disabled={busy}
                    required
                    aria-describedby={
                      blockedReason !== null ? "compilation-hint" : undefined
                    }
                  />
                </div>
                <div className="compilation-dialog__field">
                  <label htmlFor="compilation-author">Autor</label>
                  <input
                    id="compilation-author"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    disabled={busy}
                  />
                </div>
                <div className="compilation-dialog__field">
                  <label htmlFor="compilation-language">Idioma (BCP-47)</label>
                  <input
                    id="compilation-language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    disabled={busy}
                  />
                </div>
              </fieldset>

              {preview !== null && (
                <section
                  ref={previewRef}
                  className="compilation-dialog__preview"
                  aria-labelledby="compilation-preview-title"
                >
                  <h3 id="compilation-preview-title">Previsualización</h3>
                  <p>
                    {preview.chapterCount} capítulos · {preview.wordCount}{" "}
                    palabras
                  </p>
                  <ol>
                    {preview.entries.map((entry, index) => (
                      <li
                        key={`${index}-${entry.title}`}
                        style={{ paddingLeft: `${entry.depth}rem` }}
                      >
                        {entry.title}
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </div>
          </div>

          <footer className="compilation-dialog__footer">
            <div className="compilation-dialog__status">
              {busy && (
                <div className="compilation-dialog__progress">
                  <progress
                    max={100}
                    value={progressPercent}
                    aria-label="Progreso de compilación"
                  />
                  <span>
                    {progress !== null
                      ? STAGE_LABELS[progress.stage]
                      : "Iniciando"}{" "}
                    · {progressPercent}%
                  </span>
                </div>
              )}
              {!busy && blockedReason !== null && (
                <p id="compilation-hint" className="compilation-dialog__hint">
                  {blockedReason}
                </p>
              )}
              {errorMessage !== null && (
                <p
                  role="alert"
                  className="compilation-dialog__message compilation-dialog__message--error"
                >
                  {errorMessage}
                </p>
              )}
              {outcome?.status === "saved" && (
                <p
                  role="status"
                  className="compilation-dialog__message compilation-dialog__message--success"
                >
                  Archivo guardado: {outcome.filePaths?.join(", ")}
                </p>
              )}
              {outcome?.status === "cancelled" && (
                <p role="status" className="compilation-dialog__message">
                  Exportación cancelada.
                </p>
              )}
            </div>
            <div className="compilation-dialog__actions">
              <button
                type="button"
                className="secondary-button"
                onClick={handlePreview}
                disabled={!canCompile}
              >
                Previsualizar
              </button>
              <button
                type="submit"
                className="primary-button"
                disabled={!canCompile}
              >
                {busy ? "Exportando…" : "Exportar"}
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  );
}
