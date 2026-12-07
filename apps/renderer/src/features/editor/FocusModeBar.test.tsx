// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_FOCUS_PREFERENCES,
  FOCUS_WORD_GOAL_MAX,
} from "./focus-mode.js";
import { FocusModeBar, type FocusModeBarProps } from "./FocusModeBar.js";

function renderBar(overrides: Partial<FocusModeBarProps> = {}) {
  const props: FocusModeBarProps = {
    sessionWords: 0,
    progress: null,
    exitPending: false,
    preferences: DEFAULT_FOCUS_PREFERENCES,
    requestExit: vi.fn(),
    confirmExit: vi.fn(),
    cancelExit: vi.fn(),
    updatePreferences: vi.fn(),
    ...overrides,
  };
  render(<FocusModeBar {...props} />);
  return props;
}

describe("FocusModeBar", () => {
  afterEach(() => cleanup());

  it("offers keep-writing as the focused default in the exit confirmation", () => {
    const props = renderBar({ exitPending: true, sessionWords: 12 });

    const keepWriting = screen.getByRole("button", {
      name: "Seguir escribiendo",
    });
    expect(document.activeElement).toBe(keepWriting);
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    fireEvent.click(keepWriting);
    expect(props.cancelExit).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole("button", { name: "Salir de todos modos" }),
    );
    expect(props.confirmExit).toHaveBeenCalledTimes(1);
  });

  it("hides the confirmation when no exit is pending", () => {
    renderBar({ exitPending: false });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("commits a valid goal on Enter and rejects an out-of-range one", () => {
    const props = renderBar();
    const goal = screen.getByLabelText("Meta de palabras por sesión");

    fireEvent.change(goal, {
      target: { value: String(FOCUS_WORD_GOAL_MAX + 1) },
    });
    fireEvent.keyDown(goal, { key: "Enter" });
    expect(props.updatePreferences).not.toHaveBeenCalled();
    expect(goal.getAttribute("aria-invalid")).toBe("true");

    fireEvent.change(goal, { target: { value: "250" } });
    fireEvent.keyDown(goal, { key: "Enter" });
    expect(props.updatePreferences).toHaveBeenLastCalledWith({
      focusWordGoal: 250,
    });
  });

  it("clears the goal when the field is emptied", () => {
    const props = renderBar({
      preferences: { ...DEFAULT_FOCUS_PREFERENCES, focusWordGoal: 300 },
    });
    const goal = screen.getByLabelText("Meta de palabras por sesión");

    fireEvent.change(goal, { target: { value: "" } });
    fireEvent.blur(goal);

    expect(props.updatePreferences).toHaveBeenLastCalledWith({
      focusWordGoal: null,
    });
  });

  it("shows progress toward the goal and announces when it is reached", () => {
    renderBar({
      sessionWords: 210,
      progress: {
        goal: 200,
        written: 210,
        percent: 100,
        remaining: 0,
        reached: true,
      },
    });

    expect(
      screen.getByRole("progressbar", {
        name: "Progreso de la meta de sesión",
      }),
    ).toBeTruthy();
    expect(screen.getByText("Meta alcanzada")).toBeTruthy();
  });

  it("persists the chosen background", () => {
    const props = renderBar();
    fireEvent.click(screen.getByRole("radio", { name: /oscuro/i }));
    expect(props.updatePreferences).toHaveBeenCalledWith({
      focusBackground: "night",
    });
  });
});
