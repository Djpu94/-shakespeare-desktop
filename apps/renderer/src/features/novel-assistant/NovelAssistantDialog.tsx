import { useEffect, useRef, useState } from "react";
import {
  NOVEL_ASSISTANT_ANSWER_MAX_LENGTHS,
  NOVEL_ASSISTANT_STEPS,
  buildNovelAssistantMarkdown,
  createEmptyNovelAssistantAnswers,
  getNovelAssistantStepPlainText,
  plainTextToRichTextDocument,
  serializeRichTextContent,
  validateNovelAssistantAnswers,
} from "@shakespeare/shared";
import type {
  NovelAssistantAnswerKey,
  NovelAssistantAnswers,
  NovelStructureNode,
  Project,
} from "@shakespeare/shared";
import { getErrorMessage, unwrapIpcResult } from "../../lib/ipc-result.js";

const PREVIEW_STEP = NOVEL_ASSISTANT_STEPS.length;

const KIND_LABELS: Record<string, string> = {
  folder: "Carpeta",
  document: "Documento",
  scene: "Escena",
  character: "Personaje",
  location: "Lugar",
  research: "Nota",
  plot: "Trama",
};

interface NovelAssistantDialogProps {
  project: Project;
  onBinderChanged: () => Promise<void>;
  onClose: () => void;
}

async function fetchPreview(
  answers: NovelAssistantAnswers,
): Promise<NovelStructureNode | null> {
  if (validateNovelAssistantAnswers(answers).length > 0) {
    return null;
  }
  return unwrapIpcResult(
    await window.shakespeare.previewNovelStructure(answers),
  );
}

export function NovelAssistantDialog({
  project,
  onBinderChanged,
  onClose,
}: NovelAssistantDialogProps) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<NovelAssistantAnswers>(
    createEmptyNovelAssistantAnswers,
  );
  const [currentStep, setCurrentStep] = useState(1);
  const [generated, setGenerated] = useState(false);
  const [preview, setPreview] = useState<NovelStructureNode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const progress = unwrapIpcResult(
          await window.shakespeare.getNovelAssistant(project.id),
        );
        if (cancelled) {
          return;
        }
        setAnswers(progress.answers);
        setCurrentStep(progress.currentStep);
        setGenerated(progress.generatedAt !== null);
        if (progress.currentStep === PREVIEW_STEP) {
          setPreview(await fetchPreview(progress.answers));
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(getErrorMessage(loadError));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [project.id]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [currentStep]);

  async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setError(null);
    try {
      return await action();
    } catch (actionError) {
      setError(getErrorMessage(actionError));
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function saveProgress(step: number): Promise<boolean> {
    const saved = await run(async () =>
      unwrapIpcResult(
        await window.shakespeare.saveNovelAssistant({
          projectId: project.id,
          currentStep: step,
          answers,
        }),
      ),
    );
    return saved !== undefined;
  }

  async function goToStep(step: number) {
    if (step === currentStep || busy) {
      return;
    }
    setStatus(null);
    if (!(await saveProgress(step))) {
      return;
    }
    setCurrentStep(step);
    if (step === PREVIEW_STEP) {
      const nextPreview = await run(() => fetchPreview(answers));
      setPreview(nextPreview ?? null);
    }
  }

  async function closeAssistant() {
    if (await saveProgress(currentStep)) {
      onClose();
    }
  }

  function updateAnswer(key: NovelAssistantAnswerKey, value: string) {
    setAnswers((current) => ({ ...current, [key]: value }));
    setStatus(null);
  }

  async function confirmGeneration() {
    setStatus(null);
    const result = await run(async () => {
      const created = unwrapIpcResult(
        await window.shakespeare.generateNovelStructure({
          projectId: project.id,
          answers,
        }),
      );
      setGenerated(true);
      await onBinderChanged();
      return created;
    });
    if (result !== undefined) {
      setStatus(
        `Estructura creada: ${result.nodeCount} nodos en el Binder. Puedes cerrar el asistente.`,
      );
    }
  }

  async function insertStepAsNote(stepTitle: string, text: string) {
    setStatus(null);
    const created = await run(async () => {
      const node = unwrapIpcResult(
        await window.shakespeare.createBinderNode({
          projectId: project.id,
          parentId: null,
          kind: "research",
          title: stepTitle,
          content: serializeRichTextContent(plainTextToRichTextDocument(text)),
          metadata: {},
        }),
      );
      await onBinderChanged();
      return node;
    });
    if (created !== undefined) {
      setStatus(`Nota «${stepTitle}» insertada en el Binder como nodo nuevo.`);
    }
  }

  function exportMarkdown() {
    const blob = new Blob([buildNovelAssistantMarkdown(answers)], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "asistente-de-novela.md";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    setStatus("Respuestas exportadas como Markdown.");
  }

  const step = NOVEL_ASSISTANT_STEPS[currentStep - 1];
  const issues = validateNovelAssistantAnswers(answers);
  const isPreviewStep = currentStep === PREVIEW_STEP;
  const stepKey = step?.id !== "preview" ? step?.id : undefined;
  const stepIssues =
    stepKey === undefined
      ? []
      : issues.filter((issue) => issue.stepId === stepKey);
  const canConfirm =
    !generated && !busy && preview !== null && issues.length === 0;

  return (
    <div
      className="novel-assistant-overlay"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          void closeAssistant();
        }
      }}
    >
      <section
        aria-labelledby="novel-assistant-title"
        aria-modal="true"
        className="novel-assistant"
        role="dialog"
      >
        <header className="novel-assistant-header">
          <h2 id="novel-assistant-title">Asistente de novela</h2>
          <p>{project.name}</p>
        </header>

        {loading ? (
          <p>Cargando progreso…</p>
        ) : (
          <>
            <nav aria-label="Pasos del asistente">
              <ol className="novel-assistant-steps">
                {NOVEL_ASSISTANT_STEPS.map((item, index) => {
                  const stepNumber = index + 1;
                  return (
                    <li key={item.id}>
                      <button
                        aria-current={
                          stepNumber === currentStep ? "step" : undefined
                        }
                        className="secondary-button"
                        disabled={busy}
                        type="button"
                        onClick={() => void goToStep(stepNumber)}
                      >
                        {stepNumber}. {item.title}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            {step !== undefined && (
              <div className="novel-assistant-body">
                <h3 ref={headingRef} tabIndex={-1}>
                  {step.title}
                </h3>
                <p className="novel-assistant-explanation">
                  {step.explanation}
                </p>

                {isPreviewStep ? (
                  <>
                    <NovelAssistantPreview
                      issues={issues}
                      preview={preview}
                      onJump={(stepNumber) => void goToStep(stepNumber)}
                    />
                    {!generated && (
                      <NovelAssistantProposalCard
                        busy={busy}
                        canApply={canConfirm}
                        nodeCount={
                          preview === null ? 0 : countStructureNodes(preview)
                        }
                        onApply={() => void confirmGeneration()}
                        onDiscard={() => void closeAssistant()}
                        onEdit={() => void goToStep(PREVIEW_STEP - 1)}
                      />
                    )}
                  </>
                ) : (
                  stepKey !== undefined && (
                    <div className="novel-assistant-field">
                      <label htmlFor={`novel-assistant-${stepKey}`}>
                        {step.required ? "Obligatorio. " : ""}
                        {step.list ? "Una entrada por línea" : "Respuesta"}
                      </label>
                      <textarea
                        aria-describedby={
                          stepIssues.length > 0
                            ? `novel-assistant-${stepKey}-errors`
                            : undefined
                        }
                        aria-invalid={stepIssues.length > 0}
                        id={`novel-assistant-${stepKey}`}
                        maxLength={NOVEL_ASSISTANT_ANSWER_MAX_LENGTHS[stepKey]}
                        readOnly={generated}
                        rows={step.list ? 8 : 5}
                        value={answers[stepKey]}
                        onChange={(event) =>
                          updateAnswer(stepKey, event.target.value)
                        }
                      />
                      {stepIssues.length > 0 && (
                        <ul
                          className="novel-assistant-errors"
                          id={`novel-assistant-${stepKey}-errors`}
                        >
                          {stepIssues.map((issue) => (
                            <li key={issue.message}>{issue.message}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )
                )}
              </div>
            )}

            {error !== null && <p role="alert">{error}</p>}
            {status !== null && <p role="status">{status}</p>}

            <footer className="novel-assistant-actions">
              <div>
                <button
                  className="secondary-button"
                  disabled={busy || currentStep === 1}
                  type="button"
                  onClick={() => void goToStep(currentStep - 1)}
                >
                  Anterior
                </button>
                <button
                  className="secondary-button"
                  disabled={busy || currentStep === PREVIEW_STEP}
                  type="button"
                  onClick={() => void goToStep(currentStep + 1)}
                >
                  Siguiente
                </button>
              </div>
              <div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={exportMarkdown}
                >
                  Exportar Markdown
                </button>
                {stepKey !== undefined && (
                  <button
                    className="secondary-button"
                    disabled={busy || generated}
                    type="button"
                    onClick={() =>
                      void insertStepAsNote(
                        step?.title ?? "",
                        getNovelAssistantStepPlainText(answers, stepKey),
                      )
                    }
                  >
                    Insertar como nota
                  </button>
                )}
                {!(isPreviewStep && !generated) && (
                  <button
                    className="secondary-button"
                    disabled={busy}
                    type="button"
                    onClick={() => void closeAssistant()}
                  >
                    Cerrar
                  </button>
                )}
              </div>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}

interface NovelAssistantProposalCardProps {
  busy: boolean;
  canApply: boolean;
  nodeCount: number;
  onApply(): void;
  onDiscard(): void;
  onEdit(): void;
}

function countStructureNodes(node: NovelStructureNode): number {
  return (
    1 +
    node.children.reduce(
      (total, child) => total + countStructureNodes(child),
      0,
    )
  );
}

function NovelAssistantProposalCard({
  busy,
  canApply,
  nodeCount,
  onApply,
  onDiscard,
  onEdit,
}: NovelAssistantProposalCardProps) {
  return (
    <section
      aria-labelledby="novel-assistant-proposal-title"
      className="proposal-card"
    >
      <h4 id="novel-assistant-proposal-title">Propuesta de estructura</h4>
      <p className="proposal-card-scope">
        Alcance: se crearán {nodeCount} nodos nuevos en el Binder. No se
        modifica ningún nodo existente.
      </p>
      <div className="proposal-card-actions">
        <button
          className="primary-button"
          disabled={!canApply}
          type="button"
          onClick={onApply}
        >
          {busy ? "Creando…" : "Aplicar"}
        </button>
        <button
          className="secondary-button"
          disabled={busy}
          type="button"
          onClick={onEdit}
        >
          Editar
        </button>
        <button
          className="secondary-button"
          disabled={busy}
          type="button"
          onClick={onDiscard}
        >
          Descartar
        </button>
      </div>
    </section>
  );
}

interface NovelAssistantPreviewProps {
  issues: ReturnType<typeof validateNovelAssistantAnswers>;
  preview: NovelStructureNode | null;
  onJump: (stepNumber: number) => void;
}

function NovelAssistantPreview({
  issues,
  preview,
  onJump,
}: NovelAssistantPreviewProps) {
  if (issues.length > 0) {
    return (
      <div>
        <p>Corrige estos campos antes de crear la estructura:</p>
        <ul className="novel-assistant-errors">
          {issues.map((issue) => {
            const stepIndex = NOVEL_ASSISTANT_STEPS.findIndex(
              (item) => item.id === issue.stepId,
            );
            return (
              <li key={`${issue.stepId}-${issue.message}`}>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => onJump(stepIndex + 1)}
                >
                  {NOVEL_ASSISTANT_STEPS[stepIndex]?.title}
                </button>
                : {issue.message}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  if (preview === null) {
    return <p>Cargando vista previa…</p>;
  }

  return (
    <div className="novel-assistant-preview">
      <p>
        Esto es lo que se creará en el Binder. Nada se guarda hasta que
        confirmes.
      </p>
      <ul>
        <PreviewNode node={preview} depth={0} />
      </ul>
    </div>
  );
}

function PreviewNode({
  node,
  depth,
}: {
  node: NovelStructureNode;
  depth: number;
}) {
  return (
    <li style={{ marginLeft: depth === 0 ? 0 : "1rem" }}>
      <span className="novel-assistant-kind">
        {KIND_LABELS[node.kind] ?? node.kind}
      </span>{" "}
      {node.title}
      {node.children.length > 0 && (
        <ul>
          {node.children.map((child, index) => (
            <PreviewNode
              key={`${child.title}-${index}`}
              node={child}
              depth={depth + 1}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
