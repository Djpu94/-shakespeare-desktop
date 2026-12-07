import { useEffect, useId, useState } from "react";
import {
  FOCUS_BACKGROUNDS,
  FOCUS_BACKGROUND_LABELS,
  FOCUS_WORD_GOAL_MAX,
  normalizeWordGoal,
} from "./focus-mode.js";
import type { FocusModeController } from "./use-focus-mode.js";

export type FocusModeBarProps = Pick<
  FocusModeController,
  | "sessionWords"
  | "progress"
  | "exitPending"
  | "preferences"
  | "requestExit"
  | "confirmExit"
  | "cancelExit"
  | "updatePreferences"
>;

function formatWords(count: number): string {
  return count === 1 ? "1 palabra" : `${count} palabras`;
}

export function FocusModeBar({
  sessionWords,
  progress,
  exitPending,
  preferences,
  requestExit,
  confirmExit,
  cancelExit,
  updatePreferences,
}: FocusModeBarProps) {
  const settingsId = useId();
  const goalId = useId();
  const [goalDraft, setGoalDraft] = useState(() =>
    preferences.focusWordGoal === null ? "" : String(preferences.focusWordGoal),
  );
  const [goalError, setGoalError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const goalReached = progress?.reached ?? false;

  useEffect(() => {
    if (goalReached) {
      setAnnouncement("Meta de sesión alcanzada");
    }
  }, [goalReached]);

  function commitGoal(): void {
    const trimmed = goalDraft.trim();
    if (trimmed === "") {
      setGoalError(null);
      updatePreferences({ focusWordGoal: null });
      return;
    }
    const goal = normalizeWordGoal(Number(trimmed));
    if (goal === null) {
      setGoalError(`Introduce un número entre 1 y ${FOCUS_WORD_GOAL_MAX}.`);
      return;
    }
    setGoalError(null);
    setGoalDraft(String(goal));
    updatePreferences({ focusWordGoal: goal });
  }

  return (
    <div className="focus-bar">
      <div className="focus-bar__status">
        <span className="focus-bar__count">{formatWords(sessionWords)}</span>
        {progress !== null && (
          <>
            <progress
              aria-label="Progreso de la meta de sesión"
              className="focus-bar__progress"
              max={progress.goal}
              value={progress.written}
            />
            <span className="focus-bar__goal">
              {progress.reached
                ? "Meta alcanzada"
                : `${progress.percent} % · faltan ${progress.remaining}`}
            </span>
          </>
        )}
        <span aria-live="polite" className="sr-only" role="status">
          {announcement}
        </span>
      </div>

      <div className="focus-bar__actions">
        <details className="focus-bar__settings">
          <summary aria-controls={settingsId}>Ajustes de Focus</summary>
          <div className="focus-bar__panel" id={settingsId}>
            <fieldset className="focus-bar__field">
              <legend>Fondo</legend>
              {FOCUS_BACKGROUNDS.map((background) => (
                <label key={background}>
                  <input
                    checked={preferences.focusBackground === background}
                    name={`${settingsId}-background`}
                    onChange={() =>
                      updatePreferences({ focusBackground: background })
                    }
                    type="radio"
                    value={background}
                  />{" "}
                  {FOCUS_BACKGROUND_LABELS[background]}
                </label>
              ))}
            </fieldset>

            <label className="focus-bar__field">
              <input
                checked={preferences.focusParagraph}
                onChange={(event) =>
                  updatePreferences({
                    focusParagraph: event.currentTarget.checked,
                  })
                }
                type="checkbox"
              />{" "}
              Foco en el párrafo actual
            </label>

            <label className="focus-bar__field">
              <input
                checked={preferences.focusConfirmExit}
                onChange={(event) =>
                  updatePreferences({
                    focusConfirmExit: event.currentTarget.checked,
                  })
                }
                type="checkbox"
              />{" "}
              Confirmar salida antes de alcanzar la meta
            </label>

            <div className="focus-bar__field">
              <label htmlFor={goalId}>Meta de palabras por sesión</label>
              <div className="focus-bar__goal-row">
                <input
                  aria-describedby={goalError ? `${goalId}-error` : undefined}
                  aria-invalid={goalError !== null}
                  id={goalId}
                  inputMode="numeric"
                  min={1}
                  max={FOCUS_WORD_GOAL_MAX}
                  onBlur={commitGoal}
                  onChange={(event) => setGoalDraft(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitGoal();
                    }
                  }}
                  placeholder="Sin meta"
                  type="number"
                  value={goalDraft}
                />
                {goalError !== null && (
                  <span className="focus-bar__error" id={`${goalId}-error`}>
                    {goalError}
                  </span>
                )}
              </div>
            </div>
          </div>
        </details>

        <button
          aria-keyshortcuts="Control+Shift+F Escape"
          className="secondary-button focus-bar__exit"
          onClick={requestExit}
          type="button"
        >
          Salir del modo Focus
        </button>
      </div>

      {exitPending && (
        <div
          aria-describedby={`${goalId}-exit-text`}
          aria-labelledby={`${goalId}-exit-title`}
          className="focus-bar__confirm"
          role="alertdialog"
        >
          <p id={`${goalId}-exit-title`}>¿Salir antes de alcanzar la meta?</p>
          <p id={`${goalId}-exit-text`}>
            Llevas {formatWords(sessionWords)}
            {progress !== null && ` de ${progress.goal}`}. Puedes seguir
            escribiendo.
          </p>
          <div className="focus-bar__confirm-actions">
            <button
              autoFocus
              className="primary-button"
              onClick={cancelExit}
              type="button"
            >
              Seguir escribiendo
            </button>
            <button
              className="secondary-button"
              onClick={confirmExit}
              type="button"
            >
              Salir de todos modos
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
