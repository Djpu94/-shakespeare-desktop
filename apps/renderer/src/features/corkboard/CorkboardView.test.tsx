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
import type { BinderApi } from "../binder/binder-types.js";
import { CorkboardView, NEW_SCENE_TITLE } from "./CorkboardView.js";

const PROJECT_ID = "20000000-0000-4000-8000-000000000001";
const FOLDER_ID = "10000000-0000-4000-8000-000000000001";
const NEW_ID = "30000000-0000-4000-8000-0000000000d4";

function sceneNode(id: string, title: string, position: number): BinderNode {
  return {
    id,
    projectId: PROJECT_ID,
    parentId: FOLDER_ID,
    kind: "scene",
    title,
    position,
    content: "",
    metadata: {},
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
  };
}

const FOLDER: BinderNode = {
  id: FOLDER_ID,
  projectId: PROJECT_ID,
  parentId: null,
  kind: "folder",
  title: "Capítulos",
  position: 0,
  content: null,
  metadata: {},
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
};
const ALFA = sceneNode("30000000-0000-4000-8000-0000000000a1", "Alfa", 0);
const BETA = sceneNode("30000000-0000-4000-8000-0000000000b2", "Beta", 1);
const GAMMA = sceneNode("30000000-0000-4000-8000-0000000000c3", "Gamma", 2);

function createApi(overrides: Partial<Record<keyof BinderApi, unknown>> = {}) {
  return {
    createBinderNode: vi.fn(async (input: { title: string }) => ({
      ok: true as const,
      value: sceneNode(NEW_ID, input.title, 3),
    })),
    updateBinderNode: vi.fn(
      async (input: { nodeId: string; title: string }) => ({
        ok: true as const,
        value: { ...ALFA, id: input.nodeId, title: input.title },
      }),
    ),
    moveBinderNode: vi.fn(
      async (input: { nodeId: string; position: number }) => ({
        ok: true as const,
        value: { ...ALFA, id: input.nodeId, position: input.position },
      }),
    ),
    ...overrides,
  } as unknown as BinderApi & {
    createBinderNode: ReturnType<typeof vi.fn>;
    updateBinderNode: ReturnType<typeof vi.fn>;
    moveBinderNode: ReturnType<typeof vi.fn>;
  };
}

function renderBoard(
  api: BinderApi,
  nodes: BinderNode[] = [FOLDER, ALFA, BETA, GAMMA],
) {
  const onNodesChange = vi.fn();
  const onOpenNode = vi.fn();
  const element = (current: BinderNode[]) => (
    <CorkboardView
      api={api}
      folder={FOLDER}
      nodes={current}
      onNodesChange={onNodesChange}
      onOpenNode={onOpenNode}
      projectId={PROJECT_ID}
    />
  );
  const view = render(element(nodes));
  return {
    onNodesChange,
    onOpenNode,
    rerenderWith: (next: BinderNode[]) => view.rerender(element(next)),
  };
}

function cardFor(title: string): HTMLElement {
  const article = screen
    .getByRole("heading", { name: title, level: 4 })
    .closest("article");
  if (article === null) {
    throw new Error(`No card found for ${title}`);
  }
  return article;
}

function cardTitles(): string[] {
  return screen
    .getAllByRole("heading", { level: 4 })
    .map((heading) => heading.textContent ?? "");
}

afterEach(() => {
  cleanup();
});

describe("CorkboardView", () => {
  it("shows the folder children in binder order", () => {
    renderBoard(createApi(), [FOLDER, GAMMA, ALFA, BETA]);

    expect(cardTitles()).toEqual(["Alfa", "Beta", "Gamma"]);
  });

  it("opens a card on double click and on Enter", () => {
    const { onOpenNode } = renderBoard(createApi());

    fireEvent.doubleClick(cardFor("Beta"));
    expect(onOpenNode).toHaveBeenLastCalledWith(BETA);

    fireEvent.keyDown(cardFor("Alfa"), { key: "Enter" });
    expect(onOpenNode).toHaveBeenLastCalledWith(ALFA);
  });

  it("creates a scene in the folder and starts editing its title", async () => {
    const api = createApi();
    const { onNodesChange, rerenderWith } = renderBoard(api);

    fireEvent.click(screen.getByRole("button", { name: "Nueva escena" }));

    await waitFor(() =>
      expect(api.createBinderNode).toHaveBeenCalledWith({
        projectId: PROJECT_ID,
        parentId: FOLDER_ID,
        kind: "scene",
        title: NEW_SCENE_TITLE,
        content: "",
        metadata: {},
      }),
    );
    await waitFor(() => expect(onNodesChange).toHaveBeenCalledTimes(1));
    rerenderWith(onNodesChange.mock.calls[0]?.[0] as BinderNode[]);
    expect(cardTitles()).toEqual(["Alfa", "Beta", "Gamma"]);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(
      (
        screen.getByRole("textbox", {
          name: "Título de la tarjeta",
        }) as HTMLInputElement
      ).value,
    ).toBe(NEW_SCENE_TITLE);
  });

  it("renames a card with F2 and Enter", async () => {
    const api = createApi();
    const { onNodesChange } = renderBoard(api);

    fireEvent.keyDown(cardFor("Alfa"), { key: "F2" });
    const input = screen.getByRole("textbox", {
      name: "Título de la tarjeta",
    });
    fireEvent.change(input, { target: { value: "Prólogo" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(api.updateBinderNode).toHaveBeenCalledWith({
        nodeId: ALFA.id,
        title: "Prólogo",
      }),
    );
    await waitFor(() =>
      expect(onNodesChange).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ id: ALFA.id, title: "Prólogo" }),
        ]),
      ),
    );
  });

  it("rejects an empty title without calling IPC", async () => {
    const api = createApi();
    renderBoard(api);

    fireEvent.keyDown(cardFor("Alfa"), { key: "F2" });
    const input = screen.getByRole("textbox", {
      name: "Título de la tarjeta",
    });
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect((await screen.findByRole("alert")).textContent).toBe(
      "El título es obligatorio.",
    );
    expect(api.updateBinderNode).not.toHaveBeenCalled();
  });

  it("cancels title edits on Escape", () => {
    const api = createApi();
    renderBoard(api);

    fireEvent.keyDown(cardFor("Alfa"), { key: "F2" });
    const input = screen.getByRole("textbox", {
      name: "Título de la tarjeta",
    });
    fireEvent.change(input, { target: { value: "Otro" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(api.updateBinderNode).not.toHaveBeenCalled();
    expect(cardTitles()).toEqual(["Alfa", "Beta", "Gamma"]);
  });

  it("reorders with Alt+Arrow through the shared move operation", async () => {
    const api = createApi();
    const { onNodesChange } = renderBoard(api);

    fireEvent.keyDown(cardFor("Alfa"), { key: "ArrowDown", altKey: true });

    await waitFor(() =>
      expect(api.moveBinderNode).toHaveBeenCalledWith({
        nodeId: ALFA.id,
        parentId: FOLDER_ID,
        position: 1,
      }),
    );
    await waitFor(() => expect(onNodesChange).toHaveBeenCalledTimes(1));
    const nextNodes = onNodesChange.mock.calls[0]?.[0] as BinderNode[];
    expect(
      nextNodes
        .filter((node) => node.parentId === FOLDER_ID)
        .sort((a, b) => a.position - b.position)
        .map((node) => node.title),
    ).toEqual(["Beta", "Alfa", "Gamma"]);
  });

  it("does not move the first card further up", () => {
    const api = createApi();
    renderBoard(api);

    fireEvent.keyDown(cardFor("Alfa"), { key: "ArrowUp", altKey: true });

    expect(api.moveBinderNode).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe(
      "La tarjeta ya está al principio.",
    );
  });

  it("shows an alert when the move fails and keeps the order", async () => {
    const api = createApi({
      moveBinderNode: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    const { onNodesChange } = renderBoard(api);

    fireEvent.keyDown(cardFor("Beta"), { key: "ArrowUp", altKey: true });

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(onNodesChange).not.toHaveBeenCalled();
    expect(
      within(screen.getByRole("list")).getAllByRole("listitem"),
    ).toHaveLength(3);
  });
});
