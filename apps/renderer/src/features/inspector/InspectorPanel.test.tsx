// @vitest-environment jsdom
import type { BinderNode } from "@shakespeare/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InspectorPanel, type InspectorPanelProps } from "./InspectorPanel.js";
import {
  INSPECTOR_DEFAULT_WIDTH,
  INSPECTOR_MAX_WIDTH,
  INSPECTOR_MIN_WIDTH,
} from "./inspector-layout.js";
import type { InspectorSessionSnapshot } from "./inspector-session.js";
import { readDocumentMetadataDraft } from "./inspector-metadata.js";

const NODE_ID = "11111111-1111-4111-8111-111111111111";

const node: BinderNode = {
  id: NODE_ID,
  projectId: "22222222-2222-4222-8222-222222222222",
  parentId: null,
  kind: "document",
  title: "Capítulo 1",
  position: 0,
  content: null,
  metadata: {},
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
};

function snapshot(
  overrides: Partial<InspectorSessionSnapshot["saveState"]> = {},
): InspectorSessionSnapshot {
  return {
    nodeId: NODE_ID,
    draft: readDocumentMetadataDraft({}),
    validationError: null,
    saveState: {
      documentId: NODE_ID,
      status: "saved",
      errorMessage: null,
      hasPendingChanges: false,
      ...overrides,
    },
  };
}

function renderPanel(overrides: Partial<InspectorPanelProps> = {}) {
  const props: InspectorPanelProps = {
    node,
    snapshot: snapshot(),
    zoom: 100,
    narrow: false,
    width: INSPECTOR_DEFAULT_WIDTH,
    onWidthChange: vi.fn(),
    onClose: vi.fn(),
    onSynopsisChange: vi.fn(),
    onMetadataChange: vi.fn(),
    onNotesChange: vi.fn(),
    onRetry: vi.fn(),
    snapshots: <p>Panel de snapshots</p>,
    ...overrides,
  };
  render(<InspectorPanel {...props} />);
  return props;
}

describe("InspectorPanel", () => {
  afterEach(() => {
    cleanup();
  });

  it("edits the synopsis and metadata through the provided handlers", () => {
    const props = renderPanel();

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Un resumen" },
    });
    expect(props.onSynopsisChange).toHaveBeenCalledWith("Un resumen");

    fireEvent.click(screen.getByRole("tab", { name: "Metadatos" }));
    fireEvent.change(screen.getByLabelText(/Estado/), {
      target: { value: "final" },
    });
    expect(props.onMetadataChange).toHaveBeenCalledWith({ status: "final" });
  });

  it("renders the injected snapshots panel in the Snapshots tab", () => {
    renderPanel();

    const tab = screen.getByRole("tab", { name: "Snapshots" });
    expect(tab.getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(tab);
    expect(screen.getByText("Panel de snapshots")).toBeTruthy();
  });

  it("moves between enabled tabs with arrow keys", () => {
    renderPanel();

    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(
      screen
        .getByRole("tab", { name: "Metadatos" })
        .getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("shows the save error and retries on demand", () => {
    const props = renderPanel({
      snapshot: snapshot({
        status: "error",
        errorMessage: "No se pudo guardar el documento.",
        hasPendingChanges: true,
      }),
    });

    expect(screen.getByRole("alert").textContent).toContain(
      "No se pudo guardar el documento.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(props.onRetry).toHaveBeenCalledOnce();
  });

  it("resizes with the keyboard within the allowed width range", () => {
    const props = renderPanel();

    fireEvent.keyDown(
      screen.getByRole("separator", { name: "Redimensionar inspector" }),
      { key: "ArrowLeft", shiftKey: true },
    );

    const width = vi.mocked(props.onWidthChange).mock.calls[0]?.[0];
    expect(width).toBeTypeOf("number");
    expect(width).not.toBe(INSPECTOR_DEFAULT_WIDTH);
    expect(width).toBeGreaterThanOrEqual(INSPECTOR_MIN_WIDTH);
    expect(width).toBeLessThanOrEqual(INSPECTOR_MAX_WIDTH);
  });

  it("renders as an overlay in narrow layouts and closes on Escape", () => {
    const props = renderPanel({ narrow: true });

    expect(screen.queryByRole("separator")).toBeNull();
    expect(
      screen.getByRole("complementary", { name: "Inspector del documento" })
        .className,
    ).toContain("inspector--overlay");

    fireEvent.keyDown(
      screen.getByRole("complementary", { name: "Inspector del documento" }),
      { key: "Escape" },
    );
    expect(props.onClose).toHaveBeenCalledOnce();
  });
});
