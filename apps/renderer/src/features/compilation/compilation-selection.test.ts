import type { BinderNode } from "@shakespeare/shared";
import { describe, expect, it } from "vitest";
import {
  flattenBinderTree,
  toggleNodeWithDescendants,
} from "./compilation-selection.js";

const PROJECT_ID = "10000000-0000-4000-8000-000000000001";
const NOW = "2024-05-01T10:00:00.000Z";

function id(index: number): string {
  return `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function node(
  index: number,
  overrides: Pick<BinderNode, "title" | "position"> & Partial<BinderNode>,
): BinderNode {
  return {
    id: id(index),
    projectId: PROJECT_ID,
    parentId: null,
    kind: "scene",
    content: null,
    metadata: {},
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

const nodes: BinderNode[] = [
  node(2, { title: "Escena 2", parentId: id(1), position: 1 }),
  node(1, { title: "Parte I", kind: "folder", position: 0 }),
  node(3, { title: "Escena 1", parentId: id(1), position: 0 }),
  node(4, { title: "Epílogo", position: 1 }),
];

describe("flattenBinderTree", () => {
  it("returns depth-first rows in binder order", () => {
    expect(
      flattenBinderTree(nodes).map((row) => [row.node.title, row.depth]),
    ).toEqual([
      ["Parte I", 0],
      ["Escena 1", 1],
      ["Escena 2", 1],
      ["Epílogo", 0],
    ]);
  });
});

describe("toggleNodeWithDescendants", () => {
  it("deselecting a folder also deselects its descendants", () => {
    const all = new Set(nodes.map((entry) => entry.id));

    const next = toggleNodeWithDescendants(nodes, all, id(1));

    expect([...next]).toEqual([id(4)]);
  });

  it("selecting a folder selects every descendant without touching siblings", () => {
    const next = toggleNodeWithDescendants(nodes, new Set([id(4)]), id(1));

    expect(new Set(next)).toEqual(new Set([id(1), id(2), id(3), id(4)]));
  });

  it("does not mutate the previous selection", () => {
    const previous = new Set([id(4)]);

    toggleNodeWithDescendants(nodes, previous, id(1));

    expect([...previous]).toEqual([id(4)]);
  });
});
