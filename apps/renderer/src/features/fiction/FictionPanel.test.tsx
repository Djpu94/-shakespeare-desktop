// @vitest-environment jsdom
import type { BinderNode } from "@shakespeare/shared";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FictionPanel, type FictionPanelProps } from "./FictionPanel.js";

const PROJECT_ID = "20000000-0000-4000-8000-000000000001";
const ANNA_ID = "30000000-0000-4000-8000-0000000000a1";
const CITY_ID = "30000000-0000-4000-8000-0000000000b2";
const NEW_ID = "30000000-0000-4000-8000-0000000000d4";
const TIMESTAMP = "2024-01-01T00:00:00.000Z";

function fictionNode(
  id: string,
  kind: BinderNode["kind"],
  title: string,
  position: number,
): BinderNode {
  return {
    id,
    projectId: PROJECT_ID,
    parentId: null,
    kind,
    title,
    position,
    content: kind === "folder" ? null : "",
    metadata: {},
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  };
}

const NODES: BinderNode[] = [
  fictionNode(ANNA_ID, "character", "Ana", 0),
  fictionNode(CITY_ID, "location", "Ciudad", 1),
];

function renderPanel(overrides: Partial<FictionPanelProps> = {}) {
  const api = {
    createBinderNode: vi.fn(),
    updateBinderNode: vi.fn(),
    deleteBinderNode: vi.fn(async () => ({ ok: true, value: undefined })),
    flushBinderMetadata: vi.fn(async () => ({ ok: true, value: undefined })),
  };
  const onNodesChange = vi.fn();
  const props: FictionPanelProps = {
    api: api as unknown as FictionPanelProps["api"],
    projectId: PROJECT_ID,
    nodes: NODES,
    onNodesChange,
    section: "characters",
    ...overrides,
  };
  render(<FictionPanel {...props} />);
  return { api, onNodesChange };
}

afterEach(() => {
  cleanup();
});

describe("FictionPanel", () => {
  it("lists only the entries of the active section", () => {
    renderPanel({ section: "characters" });

    const list = screen.getByRole("list", { name: "Personajes" });
    expect(within(list).getByText("Ana")).toBeTruthy();
    expect(screen.queryByText("Ciudad")).toBeNull();
  });

  it("creates a character as a root binder node and reports it", async () => {
    const created = fictionNode(NEW_ID, "character", "Lucía", 2);
    const { api, onNodesChange } = renderPanel({ section: "characters" });
    api.createBinderNode.mockResolvedValue({ ok: true, value: created });

    fireEvent.change(screen.getByLabelText("Nombre del personaje"), {
      target: { value: "  Lucía  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));

    await waitFor(() => expect(onNodesChange).toHaveBeenCalledTimes(1));
    expect(api.createBinderNode).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: PROJECT_ID,
        parentId: null,
        kind: "character",
        title: "Lucía",
      }),
    );
    expect(onNodesChange).toHaveBeenCalledWith([...NODES, created]);
  });

  it("requires a second click before deleting an entry", async () => {
    const { api, onNodesChange } = renderPanel({ section: "characters" });

    fireEvent.click(screen.getByRole("button", { name: "Ana" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar ficha" }));

    expect(api.deleteBinderNode).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Confirmar eliminación" }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar eliminación" }),
    );

    await waitFor(() =>
      expect(api.deleteBinderNode).toHaveBeenCalledWith(ANNA_ID),
    );
    expect(onNodesChange).toHaveBeenCalledWith([{ ...NODES[1], position: 0 }]);
  });

  it("moves focus between entries with arrow, Home and End keys", () => {
    renderPanel({
      section: "characters",
      nodes: [
        fictionNode(ANNA_ID, "character", "Ana", 0),
        fictionNode(NEW_ID, "character", "Lucía", 1),
      ],
    });
    const list = screen.getByRole("list", { name: "Personajes" });
    const first = within(list).getByRole("button", { name: "Ana" });
    const second = within(list).getByRole("button", { name: "Lucía" });
    first.focus();

    fireEvent.keyDown(list, { key: "ArrowDown" });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(list, { key: "ArrowDown" });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(list, { key: "Home" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(list, { key: "ArrowUp" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(list, { key: "End" });
    expect(document.activeElement).toBe(second);
  });
});
