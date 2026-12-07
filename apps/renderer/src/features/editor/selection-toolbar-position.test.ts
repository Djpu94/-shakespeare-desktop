import { describe, expect, it } from "vitest";
import { computeSelectionToolbarPosition } from "./selection-toolbar-position.js";

const container = { top: 100, left: 50, width: 600, bottom: 900 };

describe("computeSelectionToolbarPosition", () => {
  it("places the toolbar above the selection when there is room", () => {
    const selection = { top: 300, bottom: 320, left: 200, width: 100 };

    expect(computeSelectionToolbarPosition(selection, container, 32)).toEqual({
      top: 300 - 100 - 32 - 8,
      left: 200 - 50 + 50,
    });
  });

  it("falls back below the selection when the top of the container is too close", () => {
    const selection = { top: 110, bottom: 130, left: 200, width: 100 };

    expect(computeSelectionToolbarPosition(selection, container, 32).top).toBe(
      130 - 100 + 8,
    );
  });
});
