import { describe, expect, it } from "vitest";
import {
  getFocusKeyboardAction,
  getSessionWordCount,
  getWordGoalProgress,
  normalizeFocusBackground,
  normalizeWordGoal,
  shouldConfirmExit,
  type FocusKeyboardInput,
  type FocusKeyboardState,
} from "./focus-mode.js";

const idle: FocusKeyboardState = {
  active: false,
  available: true,
  exitPending: false,
  blockedByOverlay: false,
};
const focused: FocusKeyboardState = { ...idle, active: true };

function keys(
  key: string,
  modifiers: Partial<FocusKeyboardInput> = {},
): FocusKeyboardInput {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...modifiers,
  };
}

describe("getFocusKeyboardAction", () => {
  it("toggles with Ctrl+Shift+F and Cmd+Shift+F", () => {
    expect(
      getFocusKeyboardAction(
        keys("F", { ctrlKey: true, shiftKey: true }),
        idle,
      ),
    ).toBe("toggle");
    expect(
      getFocusKeyboardAction(
        keys("f", { metaKey: true, shiftKey: true }),
        focused,
      ),
    ).toBe("toggle");
  });

  it("ignores the toggle without the exact modifiers or when unavailable", () => {
    expect(
      getFocusKeyboardAction(keys("f", { ctrlKey: true }), idle),
    ).toBeNull();
    expect(
      getFocusKeyboardAction(
        keys("f", { ctrlKey: true, shiftKey: true, altKey: true }),
        idle,
      ),
    ).toBeNull();
    expect(
      getFocusKeyboardAction(keys("f", { ctrlKey: true, shiftKey: true }), {
        ...idle,
        available: false,
      }),
    ).toBeNull();
  });

  it("requests exit with Escape and cancels a pending exit", () => {
    expect(getFocusKeyboardAction(keys("Escape"), focused)).toBe("requestExit");
    expect(
      getFocusKeyboardAction(keys("Escape"), {
        ...focused,
        exitPending: true,
      }),
    ).toBe("cancelExit");
  });

  it("ignores Escape outside focus mode", () => {
    expect(getFocusKeyboardAction(keys("Escape"), idle)).toBeNull();
  });

  it("yields to open overlays and already handled events", () => {
    expect(
      getFocusKeyboardAction(keys("Escape"), {
        ...focused,
        blockedByOverlay: true,
      }),
    ).toBeNull();
    expect(
      getFocusKeyboardAction(
        { ...keys("Escape"), defaultPrevented: true },
        focused,
      ),
    ).toBeNull();
  });
});

describe("preference normalization", () => {
  it("accepts only known backgrounds", () => {
    expect(normalizeFocusBackground("sepia")).toBe("sepia");
    expect(normalizeFocusBackground("neon")).toBe("paper");
    expect(normalizeFocusBackground(undefined)).toBe("paper");
  });

  it("keeps word goals as integers within range, otherwise none", () => {
    expect(normalizeWordGoal(500)).toBe(500);
    expect(normalizeWordGoal(0)).toBeNull();
    expect(normalizeWordGoal(12.5)).toBeNull();
    expect(normalizeWordGoal(100001)).toBeNull();
    expect(normalizeWordGoal("500")).toBeNull();
  });
});

describe("session progress", () => {
  it("counts only words written since entering focus mode", () => {
    expect(getSessionWordCount(1200, 1250)).toBe(50);
    expect(getSessionWordCount(1200, 1100)).toBe(0);
  });

  it("reports progress toward a goal and caps the percentage", () => {
    expect(getWordGoalProgress(200, 50)).toEqual({
      goal: 200,
      written: 50,
      remaining: 150,
      percent: 25,
      reached: false,
    });
    expect(getWordGoalProgress(200, 260)).toMatchObject({
      remaining: 0,
      percent: 100,
      reached: true,
    });
    expect(getWordGoalProgress(null, 50)).toBeNull();
  });

  it("confirms exit only when opted in and the goal is not reached", () => {
    const pending = getWordGoalProgress(200, 50);
    const done = getWordGoalProgress(200, 200);
    expect(shouldConfirmExit(pending, true)).toBe(true);
    expect(shouldConfirmExit(pending, false)).toBe(false);
    expect(shouldConfirmExit(done, true)).toBe(false);
    expect(shouldConfirmExit(null, true)).toBe(false);
  });
});
