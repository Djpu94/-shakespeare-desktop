// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_FOCUS_PREFERENCES,
  type FocusPreferences,
} from "./focus-mode.js";
import { useFocusMode, type UseFocusModeOptions } from "./use-focus-mode.js";

function renderFocus(overrides: Partial<UseFocusModeOptions> = {}) {
  const options: UseFocusModeOptions = {
    available: true,
    blockedByOverlay: false,
    wordCount: 100,
    preferences: DEFAULT_FOCUS_PREFERENCES,
    onPreferencesChange: vi.fn(),
    ...overrides,
  };
  const hook = renderHook((props: UseFocusModeOptions) => useFocusMode(props), {
    initialProps: options,
  });
  return { ...hook, options };
}

function pressKey(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

const TOGGLE = { key: "F", ctrlKey: true, shiftKey: true };

describe("useFocusMode", () => {
  afterEach(() => cleanup());

  it("enters and leaves with Ctrl+Shift+F, preventing the default action", () => {
    const { result } = renderFocus();
    expect(result.current.active).toBe(false);

    const entering = pressKey(TOGGLE.key, TOGGLE);
    expect(entering.defaultPrevented).toBe(true);
    expect(result.current.active).toBe(true);

    pressKey("f", { ctrlKey: true, shiftKey: true });
    expect(result.current.active).toBe(false);
  });

  it("does not enter when the editor is unavailable", () => {
    const { result } = renderFocus({ available: false });
    pressKey("F", TOGGLE);
    expect(result.current.active).toBe(false);
  });

  it("is blocked by an open overlay", () => {
    const { result } = renderFocus({ blockedByOverlay: true });
    pressKey("F", TOGGLE);
    expect(result.current.active).toBe(false);
  });

  it("exits with Escape and bumps the request id so the editor regains focus", () => {
    const { result } = renderFocus();
    pressKey("F", TOGGLE);
    const before = result.current.requestId;

    pressKey("Escape");

    expect(result.current.active).toBe(false);
    expect(result.current.requestId).toBeGreaterThan(before);
  });

  it("counts words written since entering, from the baseline", () => {
    const { result, rerender, options } = renderFocus({ wordCount: 100 });
    pressKey("F", TOGGLE);
    rerender({ ...options, wordCount: 130 });
    expect(result.current.sessionWords).toBe(30);
  });

  it("asks for confirmation below the goal and exits on confirm", () => {
    const preferences: FocusPreferences = {
      ...DEFAULT_FOCUS_PREFERENCES,
      focusWordGoal: 200,
      focusConfirmExit: true,
    };
    const { result } = renderFocus({ preferences });
    pressKey("F", TOGGLE);

    pressKey("Escape");
    expect(result.current.active).toBe(true);
    expect(result.current.exitPending).toBe(true);

    act(() => result.current.confirmExit());
    expect(result.current.active).toBe(false);
  });

  it("cancels a pending exit with Escape and keeps the session", () => {
    const preferences: FocusPreferences = {
      ...DEFAULT_FOCUS_PREFERENCES,
      focusWordGoal: 200,
      focusConfirmExit: true,
    };
    const { result } = renderFocus({ preferences });
    pressKey("F", TOGGLE);
    pressKey("Escape");

    pressKey("Escape");

    expect(result.current.exitPending).toBe(false);
    expect(result.current.active).toBe(true);
  });

  it("does not block exit once the goal is reached", () => {
    const preferences: FocusPreferences = {
      ...DEFAULT_FOCUS_PREFERENCES,
      focusWordGoal: 10,
      focusConfirmExit: true,
    };
    const { result, rerender, options } = renderFocus({
      preferences,
      wordCount: 100,
    });
    pressKey("F", TOGGLE);
    rerender({ ...options, preferences, wordCount: 115 });

    expect(result.current.progress?.reached).toBe(true);
    pressKey("Escape");

    expect(result.current.active).toBe(false);
  });

  it("leaves focus mode automatically when the editor becomes unavailable", () => {
    const { result, rerender, options } = renderFocus();
    pressKey("F", TOGGLE);
    rerender({ ...options, available: false });
    expect(result.current.active).toBe(false);
  });
});
