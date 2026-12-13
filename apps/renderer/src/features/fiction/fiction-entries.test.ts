import type { BinderNode } from "@shakespeare/shared";
import { describe, expect, it } from "vitest";
import {
  MAX_ENTRY_TITLE_LENGTH,
  buildEntryCreateInput,
  removeNodeSubtree,
  replaceNode,
  validateEntryTitle,
} from "./fiction-entries.js";

function node(
  id: string,
  parentId: string | null,
  position: number,
  kind: BinderNode["kind"] = "character",
): BinderNode {
  return {
    id,
    projectId: "project-1",
    parentId,
    kind,
    title: id,
    content: null,
    position,
    metadata: {},
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
  } as BinderNode;
}

describe("validateEntryTitle", () => {
  it("rejects blank and oversized names", () => {
    expect(validateEntryTitle("   ")).not.toBeNull();
    expect(
      validateEntryTitle("x".repeat(MAX_ENTRY_TITLE_LENGTH + 1)),
    ).not.toBeNull();
  });

  it("accepts a trimmed usable name", () => {
    expect(validateEntryTitle("  Otelo ")).toBeNull();
  });
});

describe("buildEntryCreateInput", () => {
  it("creates a root-level document of the requested kind with trimmed title", () => {
    expect(
      buildEntryCreateInput({
        projectId: "project-1",
        kind: "location",
        title: "  Venecia ",
      }),
    ).toEqual({
      projectId: "project-1",
      parentId: null,
      kind: "location",
      title: "Venecia",
      content: "",
      metadata: {},
    });
  });
});

describe("replaceNode", () => {
  it("replaces only the node with the same id", () => {
    const nodes = [node("a", null, 0), node("b", null, 1)];
    const updated = { ...nodes[1]!, title: "Nuevo" };

    expect(replaceNode(nodes, updated).map((item) => item.title)).toEqual([
      "a",
      "Nuevo",
    ]);
  });
});

describe("removeNodeSubtree", () => {
  it("removes the node and its descendants, and closes the sibling gap", () => {
    const folder = node("folder", null, 0, "folder");
    const nodes = [
      folder,
      node("child", "folder", 0, "scene"),
      node("grandchild", "child", 0, "scene"),
      node("first", null, 1),
      node("second", null, 2),
    ];

    const remaining = removeNodeSubtree(nodes, folder);

    expect(remaining.map((item) => [item.id, item.position])).toEqual([
      ["first", 0],
      ["second", 1],
    ]);
  });

  it("keeps positions of nodes under other parents untouched", () => {
    const target = node("target", "parent-a", 1);
    const nodes = [
      node("parent-a", null, 0, "folder"),
      target,
      node("other", "parent-b", 3, "scene"),
    ];

    const remaining = removeNodeSubtree(nodes, target);

    expect(remaining.find((item) => item.id === "other")?.position).toBe(3);
  });
});
