import type {
  BinderNode,
  IpcResult,
  ShakespeareApi,
} from "@shakespeare/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorApi } from "../editor/editor-api.js";
import {
  MAX_DOCUMENT_SYNOPSIS_LENGTH,
  createEmptyRichTextDocument,
} from "@shakespeare/shared";
import { InspectorMetadataSession } from "./inspector-session.js";

const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const NODE_A = "11111111-1111-4111-8111-111111111111";
const NODE_B = "33333333-3333-4333-8333-333333333333";
const NODE_C = "44444444-4444-4444-8444-444444444444";

function makeNode(
  id: string,
  metadata: BinderNode["metadata"] = {},
): BinderNode {
  return {
    id,
    projectId: PROJECT_ID,
    parentId: null,
    kind: "document",
    title: `Documento ${id.slice(0, 4)}`,
    position: 0,
    content: null,
    metadata,
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
  };
}

type UpdateInput = Parameters<EditorApi["updateBinderNode"]>[0];
type FlushInput = Parameters<ShakespeareApi["flushBinderMetadata"]>[0];

function setup(
  implementation?: (input: UpdateInput) => Promise<IpcResult<BinderNode>>,
) {
  const updateBinderNode = vi.fn(
    implementation ??
      (async (input: UpdateInput) => ({
        ok: true as const,
        value: makeNode(input.nodeId, input.metadata ?? {}),
      })),
  );
  const flushBinderMetadata = vi.fn(
    (input: FlushInput): IpcResult<BinderNode> => ({
      ok: true,
      value: makeNode(input.nodeId, input.metadata),
    }),
  );
  const onNodeUpdated = vi.fn();
  const session = new InspectorMetadataSession({
    api: { updateBinderNode, flushBinderMetadata },
    onNodeUpdated,
  });
  return { session, updateBinderNode, flushBinderMetadata, onNodeUpdated };
}

describe("InspectorMetadataSession", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("debounces saves by 500 ms and keeps metadata owned by other features", async () => {
    const { session, updateBinderNode } = setup();
    await session.open(makeNode(NODE_A, { customKey: { keep: true } }));

    session.updateDraft({ synopsis: "Primera" });
    session.updateDraft({ status: "final" });

    await vi.advanceTimersByTimeAsync(499);
    expect(updateBinderNode).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(updateBinderNode).toHaveBeenCalledTimes(1);
    expect(updateBinderNode.mock.calls[0]?.[0]).toMatchObject({
      nodeId: NODE_A,
      metadata: {
        customKey: { keep: true },
        synopsis: "Primera",
        status: "final",
        labelColor: null,
        notes: null,
      },
    });
    expect(session.getSnapshot().saveState.status).toBe("saved");
  });

  it("does not save invalid drafts and reports the validation message", async () => {
    const { session, updateBinderNode } = setup();
    await session.open(makeNode(NODE_A));

    session.updateDraft({
      synopsis: "a".repeat(MAX_DOCUMENT_SYNOPSIS_LENGTH + 1),
    });
    await vi.advanceTimersByTimeAsync(1000);

    expect(updateBinderNode).not.toHaveBeenCalled();
    expect(session.getSnapshot().validationError).toContain("2000");
    expect(session.getSnapshot().saveState.hasPendingChanges).toBe(false);

    session.updateDraft({ synopsis: "Corta" });
    expect(session.getSnapshot().validationError).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    expect(updateBinderNode).toHaveBeenCalledTimes(1);
  });

  it("persists the current document before switching and keeps each draft separate", async () => {
    const { session, updateBinderNode } = setup();
    await session.open(makeNode(NODE_A, { status: "draft" }));
    session.updateDraft({ labelColor: "red" });

    await session.open(makeNode(NODE_B, { status: "revision" }));

    expect(updateBinderNode).toHaveBeenCalledTimes(1);
    expect(updateBinderNode.mock.calls[0]?.[0]).toMatchObject({
      nodeId: NODE_A,
      metadata: { labelColor: "red" },
    });
    expect(session.getSnapshot()).toMatchObject({
      nodeId: NODE_B,
      draft: { status: "revision", labelColor: null },
    });

    await session.open(
      makeNode(NODE_A, { status: "draft", labelColor: "red" }),
    );
    expect(session.getSnapshot()).toMatchObject({
      nodeId: NODE_A,
      draft: { labelColor: "red" },
    });
  });

  it("handles rapid switching A to B to C and ends on the last selection", async () => {
    const { session, updateBinderNode } = setup();
    await session.open(makeNode(NODE_A));
    session.updateDraft({ synopsis: "A" });

    const first = session.open(makeNode(NODE_B));
    const second = session.open(makeNode(NODE_C, { synopsis: "C" }));
    await Promise.all([first, second]);

    expect(session.getSnapshot()).toMatchObject({
      nodeId: NODE_C,
      draft: { synopsis: "C" },
    });
    expect(updateBinderNode.mock.calls.map(([input]) => input.nodeId)).toEqual([
      NODE_A,
    ]);
  });

  it("keeps the current document open when persisting it fails", async () => {
    const { session, updateBinderNode } = setup(async () => ({
      ok: false,
      error: { code: "INTERNAL_ERROR", message: "boom" },
    }));
    await session.open(makeNode(NODE_A));
    session.updateDraft({ synopsis: "Sin guardar" });

    const switched = await session.open(makeNode(NODE_B));

    expect(switched).toBe(false);
    expect(session.getSnapshot()).toMatchObject({
      nodeId: NODE_A,
      draft: { synopsis: "Sin guardar" },
      saveState: { status: "error", hasPendingChanges: true },
    });
    expect(session.getSnapshot().saveState.errorMessage).toContain(
      "Tu texto sigue",
    );
    expect(updateBinderNode).toHaveBeenCalledTimes(1);
  });

  it("retries a failed save and clears the error once it succeeds", async () => {
    let calls = 0;
    const { session } = setup(async (input) => {
      calls += 1;
      return calls === 1
        ? { ok: false, error: { code: "INTERNAL_ERROR", message: "boom" } }
        : { ok: true, value: makeNode(input.nodeId, input.metadata ?? {}) };
    });
    await session.open(makeNode(NODE_A));
    session.updateDraft({ status: "final" });
    await vi.advanceTimersByTimeAsync(500);
    expect(session.getSnapshot().saveState.status).toBe("error");

    await expect(session.flush()).resolves.toBe(true);
    expect(session.getSnapshot().saveState).toMatchObject({
      status: "saved",
      errorMessage: null,
      hasPendingChanges: false,
    });
  });

  it("refreshes from the store only when no edits are pending", async () => {
    const { session } = setup();
    await session.open(makeNode(NODE_A, { synopsis: "Antes" }));

    session.updateDraft({ synopsis: "Escribiendo" });
    await session.open(makeNode(NODE_A, { synopsis: "Externa" }));
    expect(session.getSnapshot().draft.synopsis).toBe("Escribiendo");

    await vi.advanceTimersByTimeAsync(500);
    await session.open(makeNode(NODE_A, { synopsis: "Externa" }));
    expect(session.getSnapshot().draft.synopsis).toBe("Externa");
  });

  it("stores empty notes as null and serialized rich text otherwise", async () => {
    const { session, updateBinderNode } = setup();
    await session.open(makeNode(NODE_A));

    session.updateNotes(createEmptyRichTextDocument());
    expect(session.getSnapshot().draft.notes).toBeNull();

    session.updateNotes({
      ...createEmptyRichTextDocument(),
      blocks: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Nota", marks: [] }],
        },
      ],
    });
    expect(session.getSnapshot().draft.notes).toEqual(expect.any(String));

    await vi.advanceTimersByTimeAsync(500);
    expect(updateBinderNode.mock.calls[0]?.[0].metadata).toMatchObject({
      notes: session.getSnapshot().draft.notes,
    });
  });

  it("persists pending metadata synchronously on close without the async channel", async () => {
    const { session, updateBinderNode, flushBinderMetadata, onNodeUpdated } =
      setup();
    await session.open(makeNode(NODE_A, { customKey: { keep: true } }));

    session.updateDraft({ status: "revision" });

    expect(session.flushForClose()).toBe(true);
    expect(flushBinderMetadata).toHaveBeenCalledWith({
      nodeId: NODE_A,
      metadata: expect.objectContaining({
        status: "revision",
        customKey: { keep: true },
      }),
    });
    expect(updateBinderNode).not.toHaveBeenCalled();
    expect(onNodeUpdated).toHaveBeenCalledOnce();
  });

  it("reports failure from flushForClose when the synchronous save is rejected", async () => {
    const { session, flushBinderMetadata } = setup();
    flushBinderMetadata.mockReturnValueOnce({
      ok: false,
      error: { code: "DB_WRITE_FAILED", message: "No se pudo guardar." },
    });
    await session.open(makeNode(NODE_A));

    session.updateDraft({ synopsis: "Pendiente" });

    expect(session.flushForClose()).toBe(false);
    expect(session.getSnapshot().saveState.status).toBe("error");
  });

  it("flushForClose succeeds without calling the API when nothing is pending", async () => {
    const { session, flushBinderMetadata } = setup();
    await session.open(makeNode(NODE_A));

    expect(session.flushForClose()).toBe(true);
    expect(flushBinderMetadata).not.toHaveBeenCalled();
  });
});
