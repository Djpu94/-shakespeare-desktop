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
import {
  OutlinerColumnWidthStore,
  defaultColumnWidths,
} from "./outliner-model.js";
import { OutlinerView, type OutlinerViewProps } from "./OutlinerView.js";

const PROJECT_ID = "20000000-0000-4000-8000-000000000001";
const FOLDER_ID = "10000000-0000-4000-8000-000000000001";

function makeNode(overrides: Partial<BinderNode> & { id: string }): BinderNode {
  return {
    projectId: PROJECT_ID,
    parentId: FOLDER_ID,
    kind: "scene",
    title: "Escena",
    position: 0,
    content: "",
    metadata: {},
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const FOLDER = makeNode({
  id: FOLDER_ID,
  parentId: null,
  kind: "folder",
  title: "Capítulos",
  content: null,
});
const ALFA = makeNode({
  id: "30000000-0000-4000-8000-0000000000a1",
  title: "Alfa",
  position: 0,
  content: "uno dos tres",
  metadata: { synopsis: "Sinopsis de Alfa", status: "draft" },
});
const BETA = makeNode({
  id: "30000000-0000-4000-8000-0000000000b2",
  title: "Beta",
  position: 1,
});
const ROOT_SCENE = makeNode({
  id: "30000000-0000-4000-8000-0000000000c3",
  parentId: null,
  title: "Prólogo",
  position: 1,
});

function createMemoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

function createApi() {
  return {
    updateBinderNode: vi.fn(
      async (input: { nodeId: string; title?: string; metadata?: unknown }) => {
        const base = [ALFA, BETA, ROOT_SCENE, FOLDER].find(
          (node) => node.id === input.nodeId,
        ) as BinderNode;
        return {
          ok: true as const,
          value: {
            ...base,
            title: input.title ?? base.title,
            metadata: (input.metadata ??
              base.metadata) as BinderNode["metadata"],
          },
        };
      },
    ),
    moveBinderNode: vi.fn(
      async (input: {
        nodeId: string;
        parentId: string | null;
        position: number;
      }) => {
        const base = [ALFA, BETA, ROOT_SCENE, FOLDER].find(
          (node) => node.id === input.nodeId,
        ) as BinderNode;
        return {
          ok: true as const,
          value: {
            ...base,
            parentId: input.parentId,
            position: input.position,
          },
        };
      },
    ),
  };
}

function renderOutliner(
  nodes: BinderNode[] = [FOLDER, ALFA, BETA, ROOT_SCENE],
  overrides: Partial<OutlinerViewProps> = {},
) {
  const api = createApi();
  const storage = createMemoryStorage();
  const props: OutlinerViewProps = {
    api: api as unknown as BinderApi,
    projectId: PROJECT_ID,
    nodes,
    onNodesChange: vi.fn(),
    onOpenNode: vi.fn(),
    widthStore: new OutlinerColumnWidthStore(storage),
    ...overrides,
  };
  const view = render(<OutlinerView {...props} />);
  return {
    api,
    storage,
    props,
    rerender: (next: BinderNode[]) =>
      view.rerender(<OutlinerView {...props} nodes={next} />),
  };
}

function rowFor(title: string): HTMLElement {
  const node = [ALFA, BETA, ROOT_SCENE, FOLDER].find((n) => n.title === title);
  const match = document.querySelector<HTMLElement>(
    `tr[data-node-id="${node?.id}"]`,
  );
  if (match === null) {
    throw new Error(`No row for ${title}`);
  }
  return match;
}

afterEach(() => {
  cleanup();
});

describe("OutlinerView hierarchy", () => {
  it("shows folder children and lets the user collapse them", () => {
    renderOutliner();

    expect(rowFor("Alfa")).toBeTruthy();
    const toggle = screen.getByRole("button", {
      name: "Contraer «Capítulos»",
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(toggle);

    expect(
      document.querySelector('tr[data-node-id="' + ALFA.id + '"]'),
    ).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Expandir «Capítulos»" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("exposes tree level and position for assistive technology", () => {
    renderOutliner();

    const alfaRow = rowFor("Alfa");
    expect(alfaRow.getAttribute("aria-level")).toBe("2");
    expect(alfaRow.getAttribute("aria-posinset")).toBe("1");
    expect(alfaRow.getAttribute("aria-setsize")).toBe("2");
  });

  it("collapses a folder with ArrowLeft and expands it with ArrowRight", () => {
    renderOutliner();
    const folderRow = rowFor("Capítulos");

    fireEvent.keyDown(folderRow, { key: "ArrowLeft" });
    expect(
      document.querySelector('tr[data-node-id="' + ALFA.id + '"]'),
    ).toBeNull();

    fireEvent.keyDown(folderRow, { key: "ArrowRight" });
    expect(
      document.querySelector('tr[data-node-id="' + ALFA.id + '"]'),
    ).not.toBeNull();
  });
});

describe("OutlinerView sorting", () => {
  it("sorts siblings by title and keeps children under their folder", () => {
    renderOutliner();

    fireEvent.click(screen.getByRole("button", { name: "Título" }));
    expect(
      screen
        .getByRole("columnheader", { name: /Título/ })
        .getAttribute("aria-sort"),
    ).toBe("ascending");

    fireEvent.click(screen.getByRole("button", { name: /Título/ }));
    const titles = Array.from(
      document.querySelectorAll<HTMLElement>("tbody tr"),
    ).map((row) => {
      const node = [ALFA, BETA, ROOT_SCENE, FOLDER].find(
        (candidate) => candidate.id === row.getAttribute("data-node-id"),
      );
      return node?.title;
    });
    expect(titles.slice(0, 3)).toEqual(["Prólogo", "Capítulos", "Beta"]);
    expect(
      screen
        .getByRole("columnheader", { name: /Título/ })
        .getAttribute("aria-sort"),
    ).toBe("descending");
  });

  it("clears the column sort on the third click", () => {
    renderOutliner();
    const header = () => screen.getByRole("columnheader", { name: /Palabras/ });

    fireEvent.click(screen.getByRole("button", { name: /Palabras/ }));
    fireEvent.click(screen.getByRole("button", { name: /Palabras/ }));
    fireEvent.click(screen.getByRole("button", { name: /Palabras/ }));

    expect(header().getAttribute("aria-sort")).toBe("none");
  });
});

describe("OutlinerView inline editing", () => {
  it("saves a trimmed title on Enter and reports the updated node", async () => {
    const { api, props } = renderOutliner();

    fireEvent.click(
      screen.getByRole("button", { name: /Editar título de «Alfa»/ }),
    );
    const input = screen.getByLabelText("Título de «Alfa»") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "  Alfa revisada  " } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(props.onNodesChange).toHaveBeenCalledTimes(1));
    expect(api.updateBinderNode).toHaveBeenCalledWith({
      nodeId: ALFA.id,
      title: "Alfa revisada",
    });
    const next = (props.onNodesChange as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0] as BinderNode[];
    expect(next.find((node) => node.id === ALFA.id)?.title).toBe(
      "Alfa revisada",
    );
  });

  it("keeps the cell open and shows an error for an empty title", async () => {
    const { api, props } = renderOutliner();

    fireEvent.click(
      screen.getByRole("button", { name: /Editar título de «Alfa»/ }),
    );
    const input = screen.getByLabelText("Título de «Alfa»") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "El título es obligatorio.",
    );
    expect(api.updateBinderNode).not.toHaveBeenCalled();
    expect(props.onNodesChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Título de «Alfa»")).toBeTruthy();
  });

  it("rejects an oversized synopsis before IPC and keeps the draft", async () => {
    const { api } = renderOutliner();

    fireEvent.click(
      screen.getByRole("button", { name: /Editar sinopsis de «Alfa»/ }),
    );
    const input = screen.getByLabelText(
      "Sinopsis de «Alfa»",
    ) as HTMLInputElement;
    const tooLong = "x".repeat(2001);
    fireEvent.change(input, { target: { value: tooLong } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(api.updateBinderNode).not.toHaveBeenCalled();
    expect(
      (screen.getByLabelText("Sinopsis de «Alfa»") as HTMLInputElement).value,
    ).toBe(tooLong);
  });

  it("cancels an edit with Escape without calling IPC", () => {
    const { api } = renderOutliner();

    fireEvent.click(
      screen.getByRole("button", { name: /Editar título de «Alfa»/ }),
    );
    const input = screen.getByLabelText("Título de «Alfa»");
    fireEvent.change(input, { target: { value: "Otro" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(screen.queryByLabelText("Título de «Alfa»")).toBeNull();
    expect(api.updateBinderNode).not.toHaveBeenCalled();
  });

  it("saves status through the shared metadata command", async () => {
    const { api } = renderOutliner();

    fireEvent.click(
      screen.getByRole("button", { name: /Editar estado de «Alfa»/ }),
    );
    fireEvent.change(screen.getByLabelText("Estado de «Alfa»"), {
      target: { value: "final" },
    });

    await waitFor(() => expect(api.updateBinderNode).toHaveBeenCalledTimes(1));
    const payload = api.updateBinderNode.mock.calls[0]?.[0] as {
      metadata: Record<string, unknown>;
    };
    expect(payload.metadata).toMatchObject({
      status: "final",
      synopsis: "Sinopsis de Alfa",
    });
  });
});

describe("OutlinerView reordering and navigation", () => {
  it("moves a sibling down with Alt+ArrowDown through the shared move", async () => {
    const { api } = renderOutliner();

    fireEvent.keyDown(rowFor("Alfa"), { key: "ArrowDown", altKey: true });

    await waitFor(() => expect(api.moveBinderNode).toHaveBeenCalled());
    expect(api.moveBinderNode).toHaveBeenCalledWith(
      expect.objectContaining({ nodeId: ALFA.id, position: 1 }),
    );
  });

  it("refuses to reorder while a column sort hides the binder order", () => {
    const { api } = renderOutliner();
    fireEvent.click(screen.getByRole("button", { name: "Título" }));

    fireEvent.keyDown(rowFor("Alfa"), { key: "ArrowDown", altKey: true });

    expect(api.moveBinderNode).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain(
      "Quita el orden por columna",
    );
  });

  it("opens a scene with Enter and the explicit open button", () => {
    const { props } = renderOutliner();

    fireEvent.keyDown(rowFor("Alfa"), { key: "Enter" });
    expect(props.onOpenNode).toHaveBeenCalledWith(
      expect.objectContaining({ id: ALFA.id }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Abrir «Beta» en el editor" }),
    );
    expect(props.onOpenNode).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: BETA.id }),
    );
  });

  it("reflects binder changes made elsewhere on rerender", () => {
    const { rerender } = renderOutliner();

    rerender([FOLDER, { ...ALFA, title: "Alfa renombrada" }, BETA, ROOT_SCENE]);

    expect(screen.getByText("Alfa renombrada")).toBeTruthy();
  });
});

describe("OutlinerView column widths", () => {
  it("resizes a column with the keyboard and persists it per project", () => {
    const { storage } = renderOutliner();
    const separator = screen.getByRole("separator", {
      name: "Ancho de la columna Título",
    });
    const before = Number(separator.getAttribute("aria-valuenow"));

    fireEvent.keyDown(separator, { key: "ArrowRight" });

    const after = Number(separator.getAttribute("aria-valuenow"));
    expect(after).toBeGreaterThan(before);
    const persisted = JSON.parse(
      storage.getItem("shakespeare.outliner.columns." + PROJECT_ID) ?? "{}",
    ) as Record<string, number>;
    expect(persisted.title).toBe(after);
    expect(persisted.synopsis).toBe(defaultColumnWidths().synopsis);
  });

  it("scopes the rendered table to the outliner section", () => {
    renderOutliner();

    const table = screen.getByRole("treegrid");
    expect(within(table).getAllByRole("columnheader").length).toBe(5);
  });
});
