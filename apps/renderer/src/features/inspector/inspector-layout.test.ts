import { describe, expect, it } from "vitest";
import {
  INSPECTOR_MAX_WIDTH,
  INSPECTOR_MIN_WIDTH,
  clampInspectorWidth,
  getNextInspectorTab,
  resizeInspectorWidthByKey,
} from "./inspector-layout.js";

describe("inspector layout", () => {
  it("clamps the width to the supported range", () => {
    expect(clampInspectorWidth(100)).toBe(INSPECTOR_MIN_WIDTH);
    expect(clampInspectorWidth(9999)).toBe(INSPECTOR_MAX_WIDTH);
    expect(clampInspectorWidth(Number.NaN)).toBe(320);
  });

  it("resizes from the keyboard with arrows, Shift and Home/End", () => {
    expect(resizeInspectorWidthByKey(300, "ArrowLeft", false)).toBe(316);
    expect(resizeInspectorWidthByKey(400, "ArrowRight", true)).toBe(336);
    expect(resizeInspectorWidthByKey(300, "ArrowRight", true)).toBe(
      INSPECTOR_MIN_WIDTH,
    );
    expect(resizeInspectorWidthByKey(300, "Home", false)).toBe(
      INSPECTOR_MIN_WIDTH,
    );
    expect(resizeInspectorWidthByKey(300, "End", false)).toBe(
      INSPECTOR_MAX_WIDTH,
    );
    expect(resizeInspectorWidthByKey(300, "a", false)).toBeNull();
  });

  it("moves between enabled tabs with arrows, wrapping, and Home/End", () => {
    expect(getNextInspectorTab("synopsis", "ArrowRight")).toBe("metadata");
    expect(getNextInspectorTab("notes", "ArrowRight")).toBe("synopsis");
    expect(getNextInspectorTab("synopsis", "ArrowLeft")).toBe("notes");
    expect(getNextInspectorTab("metadata", "End")).toBe("notes");
    expect(getNextInspectorTab("metadata", "Home")).toBe("synopsis");
  });

  it("never selects the disabled snapshots tab", () => {
    expect(getNextInspectorTab("notes", "ArrowRight")).not.toBe("snapshots");
    expect(getNextInspectorTab("notes", "End")).not.toBe("snapshots");
  });
});
