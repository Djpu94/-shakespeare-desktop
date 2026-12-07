export const FOCUS_BACKGROUNDS = ["paper", "sepia", "night"] as const;
export type FocusBackground = (typeof FOCUS_BACKGROUNDS)[number];

export const FOCUS_BACKGROUND_LABELS: Record<FocusBackground, string> = {
  paper: "Claro",
  sepia: "Sepia",
  night: "Oscuro",
};

export const FOCUS_WORD_GOAL_MAX = 100000;

export interface FocusPreferences {
  readonly focusBackground: FocusBackground;
  readonly focusParagraph: boolean;
  readonly focusWordGoal: number | null;
  readonly focusConfirmExit: boolean;
}

export const DEFAULT_FOCUS_PREFERENCES: FocusPreferences = {
  focusBackground: "paper",
  focusParagraph: false,
  focusWordGoal: null,
  focusConfirmExit: false,
};

export interface FocusKeyboardInput {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly defaultPrevented?: boolean;
}

export interface FocusKeyboardState {
  readonly active: boolean;
  readonly available: boolean;
  readonly exitPending: boolean;
  readonly blockedByOverlay: boolean;
}

export type FocusKeyboardAction = "toggle" | "requestExit" | "cancelExit";

/**
 * Resolves the Focus Mode shortcut. Ctrl/Cmd+Shift+F toggles the mode, and
 * Escape exits it (or cancels a pending exit confirmation).
 */
export function getFocusKeyboardAction(
  input: FocusKeyboardInput,
  state: FocusKeyboardState,
): FocusKeyboardAction | null {
  if (input.defaultPrevented || input.altKey || state.blockedByOverlay) {
    return null;
  }

  if (
    (input.ctrlKey || input.metaKey) &&
    input.shiftKey &&
    input.key.toLowerCase() === "f"
  ) {
    return state.available || state.active ? "toggle" : null;
  }

  if (input.key === "Escape" && !input.ctrlKey && !input.metaKey) {
    if (!state.active) {
      return null;
    }
    return state.exitPending ? "cancelExit" : "requestExit";
  }

  return null;
}

export function normalizeFocusBackground(value: unknown): FocusBackground {
  return typeof value === "string" &&
    (FOCUS_BACKGROUNDS as readonly string[]).includes(value)
    ? (value as FocusBackground)
    : DEFAULT_FOCUS_PREFERENCES.focusBackground;
}

export function normalizeWordGoal(value: unknown): number | null {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > FOCUS_WORD_GOAL_MAX
  ) {
    return null;
  }
  return value;
}

/** Words written during the session: the document count minus the count at entry. */
export function getSessionWordCount(baseline: number, current: number): number {
  return Math.max(0, current - baseline);
}

export interface WordGoalProgress {
  readonly goal: number;
  readonly written: number;
  readonly remaining: number;
  readonly percent: number;
  readonly reached: boolean;
}

export function getWordGoalProgress(
  goal: number | null,
  written: number,
): WordGoalProgress | null {
  if (goal === null) {
    return null;
  }
  const safeWritten = Math.max(0, written);
  return {
    goal,
    written: safeWritten,
    remaining: Math.max(0, goal - safeWritten),
    percent: Math.min(100, Math.floor((safeWritten / goal) * 100)),
    reached: safeWritten >= goal,
  };
}

/**
 * Exit confirmation only applies when the user opted in and the session goal
 * has not been reached. It never blocks an exit that is already confirmed.
 */
export function shouldConfirmExit(
  progress: WordGoalProgress | null,
  confirmEnabled: boolean,
): boolean {
  return confirmEnabled && progress !== null && !progress.reached;
}
