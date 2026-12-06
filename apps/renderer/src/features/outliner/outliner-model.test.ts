// @vitest-environment node
import type { BinderNode } from "@shakespeare/shared";
import { describe, expect, it } from "vitest";
import {
  buildOutlinerRows,
  clampColumnWidth,
  OUTLINER_COLUMN_MAX_WIDTH,
  OUTLINER_COLUMN_MIN_WIDTH,
  OutlinerColumnWidthStore,
  defaultColumnWidths,
} from "./outliner-model.js";

const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const FOLDER_ID = "00000000-0000-4000-8000-000000000001";

function makeNode(overrides: Partial<BinderNode> & { id: string }): BinderNode {
  return {
    projectId: PROJECT_ID,
    parentId: null,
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

const folder = makeNode({
  id: FOLDER_ID,
  kind: "folder",
  title: "Acto I",
  content: null,
});
const alpha = makeNode({
  id: "10000000-0000-4000-8000-000000000001",
  parentId: FOLDER_ID,
  title: "Alfa",
  position: 0,
  content: "uno dos tres",
  metadata: { synopsis: "Zeta", status: "final" },
});
const beta = makeNode({
  id: "10000000-0000-4000-8000-000000000002",
  parentId: FOLDER_ID,
  title: "Beta",
  position: 1,
  content: "uno",
  metadata: { synopsis: "Alfa", status: "draft" },
});
const root = makeNode({
  id: "10000000-0000-4000-8000-000000000003",
  title: "Prólogo",
  position: 1,
  content: "a b c d e f g",
});

const nodes = [folder, alpha, beta, root];

describe("buildOutlinerRows", () => {
  it("hides children of collapsed folders and exposes hasChildren", () => {
    const rows = buildOutlinerRows(nodes, new Set());

    expect(rows.map((row) => row.node.title)).toEqual(["Acto I", "Prólogo"]);
    expect(rows[0]?.hasChildren).toBe(true);
    expect(rows[0]?.expanded).toBe(false);
  });

  it("shows children with their level when the folder is expanded", () => {
    const rows = buildOutlinerRows(nodes, new Set([FOLDER_ID]));

    expect(rows.map((row) => [row.node.title, row.level])).toEqual([
      ["Acto I", 1],
      ["Alfa", 2],
      ["Beta", 2],
      ["Prólogo", 1],
    ]);
  });

  it("sorts siblings only, so children stay under their folder", () => {
    const rows = buildOutlinerRows(nodes, new Set([FOLDER_ID]), {
      column: "title",
      direction: "desc",
    });

    expect(rows.map((row) => row.node.title)).toEqual([
      "Prólogo",
      "Acto I",
      "Beta",
      "Alfa",
    ]);
  });

  it("sorts by synopsis and status from shared metadata", () => {
    const bySynopsis = buildOutlinerRows(nodes, new Set([FOLDER_ID]), {
      column: "synopsis",
      direction: "asc",
    });
    const folderChildren = bySynopsis.filter((row) => row.level === 2);
    expect(folderChildren.map((row) => row.node.title)).toEqual([
      "Beta",
      "Alfa",
    ]);

    const byStatus = buildOutlinerRows(nodes, new Set([FOLDER_ID]), {
      column: "status",
      direction: "asc",
    });
    expect(
      byStatus.filter((row) => row.level === 2).map((row) => row.node.title),
    ).toEqual(["Beta", "Alfa"]);
  });

  it("counts words from rich text and reports zero for folders", () => {
    const rows = buildOutlinerRows(nodes, new Set([FOLDER_ID]));
    const byTitle = new Map(rows.map((row) => [row.node.title, row]));

    expect(byTitle.get("Alfa")?.wordCount).toBe(3);
    expect(byTitle.get("Prólogo")?.wordCount).toBe(7);
    expect(byTitle.get("Acto I")?.wordCount).toBe(0);
  });

  it("sorts by word count without changing sibling membership", () => {
    const rows = buildOutlinerRows(nodes, new Set([FOLDER_ID]), {
      column: "wordCount",
      direction: "desc",
    });

    expect(rows.map((row) => row.node.title)).toEqual([
      "Prólogo",
      "Acto I",
      "Alfa",
      "Beta",
    ]);
  });
});

describe("OutlinerColumnWidthStore", () => {
  function memoryStorage() {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    };
  }

  it("returns defaults when nothing is stored", () => {
    const store = new OutlinerColumnWidthStore(memoryStorage());

    expect(store.read(PROJECT_ID)).toEqual(defaultColumnWidths());
  });

  it("persists widths per project and clamps out-of-range values", () => {
    const storage = memoryStorage();
    const store = new OutlinerColumnWidthStore(storage);

    store.write(PROJECT_ID, {
      ...defaultColumnWidths(),
      title: 5000,
      status: 1,
    });

    const restored = store.read(PROJECT_ID);
    expect(restored.title).toBe(OUTLINER_COLUMN_MAX_WIDTH);
    expect(restored.status).toBe(OUTLINER_COLUMN_MIN_WIDTH);
    expect(store.read("otro-proyecto")).toEqual(defaultColumnWidths());
  });

  it("falls back to defaults for corrupt stored data", () => {
    const storage = memoryStorage();
    storage.setItem("shakespeare.outliner.columns." + PROJECT_ID, "{no json");

    expect(new OutlinerColumnWidthStore(storage).read(PROJECT_ID)).toEqual(
      defaultColumnWidths(),
    );
  });

  it("rejects non-finite widths with the minimum", () => {
    expect(clampColumnWidth(Number.NaN)).toBe(OUTLINER_COLUMN_MIN_WIDTH);
  });
});
