// @vitest-environment jsdom
import {
  plainTextToRichTextDocument,
  type BinderNode,
} from "@shakespeare/shared";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EditorApi } from "./editor-api.js";
import { useEditorWorkspace } from "./use-editor-workspace.js";

const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const FIRST_ID = "11111111-1111-4111-8111-111111111111";
const SECOND_ID = "66666666-6666-4666-8666-666666666666";

function nodeOf(id: string, title: string): BinderNode {
  return {
    id,
    projectId: PROJECT_ID,
    parentId: null,
    kind: "document",
    title,
    position: 0,
    content: null,
    metadata: {},
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
  };
}

const SNAPSHOT = {
  id: "77777777-7777-4777-8777-777777777777",
  nodeId: FIRST_ID,
  name: "Automático",
  trigger: "explicit-save" as const,
  createdAt: "2024-01-02T00:00:00.000Z",
};

function createApi(overrides: Partial<Record<keyof EditorApi, unknown>> = {}) {
  return {
    updateBinderNode: vi.fn(
      async (input: { nodeId: string; content?: string }) => ({
        ok: true as const,
        value: {
          ...nodeOf(input.nodeId, "Escena"),
          content: input.content ?? null,
        },
      }),
    ),
    flushBinderContent: vi.fn(),
    createAutomaticDocumentSnapshot: vi.fn(async () => ({
      ok: true as const,
      value: SNAPSHOT,
    })),
    restoreDocumentSnapshot: vi.fn(async () => ({
      ok: true as const,
      value: nodeOf(FIRST_ID, "Restaurada"),
    })),
    ...overrides,
  };
}

function setup(api: ReturnType<typeof createApi>) {
  const onNodeUpdated = vi.fn();
  const { result } = renderHook(() =>
    useEditorWorkspace({ api: api as unknown as EditorApi, onNodeUpdated }),
  );
  return { result, onNodeUpdated };
}

describe("useEditorWorkspace snapshots", () => {
  afterEach(() => {
    cleanup();
  });

  it("records an explicit-save snapshot only for saveNow, never for flushPending", async () => {
    const api = createApi();
    const { result } = setup(api);
    await act(async () => {
      await result.current.open(nodeOf(FIRST_ID, "Escena"));
    });

    act(() => {
      result.current.update(plainTextToRichTextDocument("Hola"));
    });
    await act(async () => {
      await result.current.flushPending();
    });
    expect(api.createAutomaticDocumentSnapshot).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.saveNow();
    });
    expect(api.createAutomaticDocumentSnapshot).toHaveBeenCalledWith({
      nodeId: FIRST_ID,
      trigger: "explicit-save",
    });
    expect(result.current.snapshotRevision).toBe(1);
  });

  it("records a scene-close snapshot for the previous document when switching scenes", async () => {
    const api = createApi();
    const { result } = setup(api);
    await act(async () => {
      await result.current.open(nodeOf(FIRST_ID, "Escena 1"));
    });
    act(() => {
      result.current.update(plainTextToRichTextDocument("Texto"));
    });

    await act(async () => {
      await result.current.open(nodeOf(SECOND_ID, "Escena 2"));
    });

    expect(api.createAutomaticDocumentSnapshot).toHaveBeenCalledWith({
      nodeId: FIRST_ID,
      trigger: "scene-close",
    });
  });

  it("keeps the revision unchanged when the repository deduplicates the snapshot", async () => {
    const api = createApi({
      createAutomaticDocumentSnapshot: vi.fn(async () => ({
        ok: true as const,
        value: null,
      })),
    });
    const { result } = setup(api);
    await act(async () => {
      await result.current.open(nodeOf(FIRST_ID, "Escena"));
    });

    await act(async () => {
      await result.current.saveNow();
    });

    expect(api.createAutomaticDocumentSnapshot).toHaveBeenCalledTimes(1);
    expect(result.current.snapshotRevision).toBe(0);
    expect(result.current.snapshotError).toBeNull();
  });

  it("reports a snapshot failure without losing the saved content", async () => {
    const api = createApi({
      createAutomaticDocumentSnapshot: vi.fn(async () => ({
        ok: false as const,
        error: { code: "INTERNAL_ERROR", message: "boom" },
      })),
    });
    const { result } = setup(api);
    await act(async () => {
      await result.current.open(nodeOf(FIRST_ID, "Escena"));
    });
    act(() => {
      result.current.update(plainTextToRichTextDocument("Guardado"));
    });

    let saved = false;
    await act(async () => {
      saved = await result.current.saveNow();
    });

    expect(saved).toBe(true);
    expect(api.updateBinderNode).toHaveBeenCalled();
    expect(result.current.snapshotError).toContain("El contenido sí se guardó");
  });

  it("restores a snapshot, notifies the updated node and bumps the revision", async () => {
    const api = createApi();
    const { result, onNodeUpdated } = setup(api);
    await act(async () => {
      await result.current.open(nodeOf(FIRST_ID, "Escena"));
    });

    let restored = false;
    await act(async () => {
      restored = await result.current.restoreSnapshot(SNAPSHOT.id);
    });

    expect(restored).toBe(true);
    expect(api.restoreDocumentSnapshot).toHaveBeenCalledWith(SNAPSHOT.id);
    expect(onNodeUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ id: FIRST_ID, title: "Restaurada" }),
    );
    expect(result.current.snapshotRevision).toBe(1);
  });
});
