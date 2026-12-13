// @vitest-environment jsdom
import type { BinderNode } from "@shakespeare/shared";
import {
  act,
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
    updateBinderNode: vi.fn(async () => ({ ok: true, value: undefined })),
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

/** Lets the inspector session finish opening the selected entry before the test edits it. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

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

  it("shows character fields and saves an edited character field", async () => {
    const { api } = renderPanel({ section: "characters" });

    fireEvent.click(screen.getByRole("button", { name: "Ana" }));
    expect(
      screen.getByRole("group", { name: "Ficha del personaje" }),
    ).toBeTruthy();
    await settle();
    fireEvent.change(screen.getByLabelText("Edad"), {
      target: { value: "34" },
    });

    await waitFor(() =>
      expect(api.updateBinderNode).toHaveBeenCalledWith(
        expect.objectContaining({
          nodeId: ANNA_ID,
          metadata: expect.objectContaining({ age: "34" }),
        }),
      ),
    );
  });

  it("shows location fields and saves the selected location type", async () => {
    const { api } = renderPanel({ section: "places" });

    fireEvent.click(screen.getByRole("button", { name: "Ciudad" }));
    expect(screen.getByRole("group", { name: "Ficha del lugar" })).toBeTruthy();
    await settle();
    fireEvent.change(screen.getByLabelText("Tipo de lugar"), {
      target: { value: "house" },
    });

    await waitFor(() =>
      expect(api.updateBinderNode).toHaveBeenCalledWith(
        expect.objectContaining({
          nodeId: CITY_ID,
          metadata: expect.objectContaining({ locationType: "house" }),
        }),
      ),
    );
  });

  it("shows plot fields and saves links to existing characters", async () => {
    const { api } = renderPanel({
      section: "plot",
      nodes: [...NODES, fictionNode(NEW_ID, "plot", "Boda", 2)],
    });

    fireEvent.click(screen.getByRole("button", { name: "Boda" }));
    expect(
      screen.getByRole("group", { name: "Ficha de la trama" }),
    ).toBeTruthy();
    await settle();
    fireEvent.click(screen.getByLabelText("Ana"));

    await waitFor(() =>
      expect(api.updateBinderNode).toHaveBeenCalledWith(
        expect.objectContaining({
          nodeId: NEW_ID,
          metadata: expect.objectContaining({ characterIds: [ANNA_ID] }),
        }),
      ),
    );
  });
});
