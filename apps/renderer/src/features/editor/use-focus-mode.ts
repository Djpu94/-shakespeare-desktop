import { useCallback, useEffect, useRef, useState } from "react";
import {
  getFocusKeyboardAction,
  getSessionWordCount,
  getWordGoalProgress,
  shouldConfirmExit,
  type FocusPreferences,
  type WordGoalProgress,
} from "./focus-mode.js";

export interface FocusModeController {
  readonly active: boolean;
  readonly available: boolean;
  readonly exitPending: boolean;
  readonly sessionWords: number;
  readonly progress: WordGoalProgress | null;
  readonly preferences: FocusPreferences;
  /** Changes every time focus mode is entered or left, so the editor can take focus. */
  readonly requestId: number;
  toggle(): void;
  requestExit(): void;
  confirmExit(): void;
  cancelExit(): void;
  updatePreferences(patch: Partial<FocusPreferences>): void;
}

export interface UseFocusModeOptions {
  readonly available: boolean;
  readonly blockedByOverlay: boolean;
  readonly wordCount: number;
  readonly preferences: FocusPreferences;
  onPreferencesChange(patch: Partial<FocusPreferences>): void;
}

interface FocusSession {
  readonly baselineWords: number;
}

/**
 * Presentation state for Focus Mode. The editor is never remounted, so the
 * caret and content survive every transition in both directions.
 */
export function useFocusMode({
  available,
  blockedByOverlay,
  wordCount,
  preferences,
  onPreferencesChange,
}: UseFocusModeOptions): FocusModeController {
  const [session, setSession] = useState<FocusSession | null>(null);
  const [exitPending, setExitPending] = useState(false);
  const [requestId, setRequestId] = useState(0);

  const active = session !== null;
  const sessionWords =
    session === null
      ? 0
      : getSessionWordCount(session.baselineWords, wordCount);
  const progress = active
    ? getWordGoalProgress(preferences.focusWordGoal, sessionWords)
    : null;

  const latest = useRef({
    available,
    active,
    exitPending,
    blockedByOverlay,
    progress,
    preferences,
  });
  latest.current = {
    available,
    active,
    exitPending,
    blockedByOverlay,
    progress,
    preferences,
  };

  const enter = useCallback(() => {
    setSession({ baselineWords: wordCount });
    setExitPending(false);
    setRequestId((id) => id + 1);
  }, [wordCount]);

  const exit = useCallback(() => {
    setSession(null);
    setExitPending(false);
    setRequestId((id) => id + 1);
  }, []);

  const requestExit = useCallback(() => {
    if (
      shouldConfirmExit(
        latest.current.progress,
        latest.current.preferences.focusConfirmExit,
      )
    ) {
      setExitPending(true);
      return;
    }
    exit();
  }, [exit]);

  const toggle = useCallback(() => {
    if (latest.current.active) {
      requestExit();
    } else if (latest.current.available) {
      enter();
    }
  }, [enter, requestExit]);

  const cancelExit = useCallback(() => setExitPending(false), []);

  useEffect(() => {
    if (!available && session !== null) {
      setSession(null);
      setExitPending(false);
    }
  }, [available, session]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      const current = latest.current;
      const action = getFocusKeyboardAction(event, {
        active: current.active,
        available: current.available,
        exitPending: current.exitPending,
        blockedByOverlay: current.blockedByOverlay,
      });
      if (action === null) {
        return;
      }

      event.preventDefault();
      if (action === "toggle") {
        toggle();
      } else if (action === "requestExit") {
        requestExit();
      } else {
        cancelExit();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggle, requestExit, cancelExit]);

  return {
    active,
    available,
    exitPending,
    sessionWords,
    progress,
    preferences,
    requestId,
    toggle,
    requestExit,
    confirmExit: exit,
    cancelExit,
    updatePreferences: onPreferencesChange,
  };
}
