import type { BinderNode } from "@shakespeare/shared";
import { describe, expect, it, vi } from "vitest";
import { InvalidBinderMoveError, moveBinderNodeInList } from "./binder-move.js";
import { getBinderChildren } from "./binder-tree.js";
import type { BinderApi } from "./binder-types.js";

const PROJECT_ID = "20000000-0000-4000-8000-000000000001";
const FOLDER_ID = "10000000-0000-4000-8000-000000000001";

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

const ALFA = sceneNode("30000000-0000-4000-8000-0000000000a1", "Alfa", 0);
const BETA = sceneNode("30000000-0000-4000-8000-0000000000b2", "Beta", 1);
const GAMMA = sceneNode("30000000-0000-4000-8000-0000000000c3", "Gamma", 2);
const NODES = [
  {
    id: FOLDER_ID,
    projectId: PROJECT_ID,
    parentId: null,
    kind: "folder" as const,
    title: "Capítulos",
    position: 0,
    content: null,
    metadata: {},
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
  },
  ALFA,
  BETA,
  GAMMA,
];

describe("moveBinderNodeInList", () => {
  it("rejects an invalid move without calling IPC", async () => {
    const moveBinderNode = vi.fn();

    await expect(
      moveBinderNodeInList({ moveBinderNode } as unknown as BinderApi, NODES, {
        nodeId: FOLDER_ID,
        parentId: FOLDER_ID,
        position: 0,
      }),
    ).rejects.toBeInstanceOf(InvalidBinderMoveError);
    expect(moveBinderNode).not.toHaveBeenCalled();
  });

  it("returns the list rebuilt from the confirmed move", async () => {
    const moved = {
      ...ALFA,
      position: 2,
      updatedAt: "2024-02-01T00:00:00.000Z",
    };
    const moveBinderNode = vi.fn(async () => ({
      ok: true as const,
      value: moved,
    }));

    const result = await moveBinderNodeInList(
      { moveBinderNode } as unknown as BinderApi,
      NODES,
      { nodeId: ALFA.id, parentId: FOLDER_ID, position: 2 },
    );

    expect(moveBinderNode).toHaveBeenCalledWith({
      nodeId: ALFA.id,
      parentId: FOLDER_ID,
      position: 2,
    });
    expect(result.moved).toEqual(moved);
    expect(
      getBinderChildren(result.nodes, FOLDER_ID).map((node) => node.title),
    ).toEqual(["Beta", "Gamma", "Alfa"]);
  });
});
