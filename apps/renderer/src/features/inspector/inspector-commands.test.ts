// @vitest-environment node
import type { BinderNode, IpcResult } from "@shakespeare/shared";
import { MAX_DOCUMENT_SYNOPSIS_LENGTH } from "@shakespeare/shared";
import { describe, expect, it, vi } from "vitest";
import type { BinderApi } from "../binder/binder-types.js";
import {
  InvalidDocumentFieldError,
  saveBinderTitle,
  saveDocumentMetadata,
} from "./inspector-commands.js";

const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const NODE_ID = "11111111-1111-4111-8111-111111111111";

function makeNode(metadata: BinderNode["metadata"] = {}): BinderNode {
  return {
    id: NODE_ID,
    projectId: PROJECT_ID,
    parentId: null,
    kind: "scene",
    title: "Escena",
    position: 0,
    content: "",
    metadata,
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
  };
}

function setup(result?: IpcResult<BinderNode>) {
  const updateBinderNode = vi.fn(
    async (input: Parameters<BinderApi["updateBinderNode"]>[0]) =>
      result ?? {
        ok: true as const,
        value: { ...makeNode(input.metadata), title: input.title ?? "Escena" },
      },
  );
  return { api: { updateBinderNode }, updateBinderNode };
}

describe("saveDocumentMetadata", () => {
  it("rejects an invalid synopsis before calling IPC", async () => {
    const { api, updateBinderNode } = setup();
    const longSynopsis = "x".repeat(MAX_DOCUMENT_SYNOPSIS_LENGTH + 1);

    await expect(
      saveDocumentMetadata(api, makeNode(), { synopsis: longSynopsis }),
    ).rejects.toBeInstanceOf(InvalidDocumentFieldError);
    expect(updateBinderNode).not.toHaveBeenCalled();
  });

  it("merges the patch and keeps metadata owned by other features", async () => {
    const { api, updateBinderNode } = setup();
    const node = makeNode({ synopsis: "Antes", customKey: "intacto" });

    await saveDocumentMetadata(api, node, { status: "final" });

    const metadata = updateBinderNode.mock.calls[0]?.[0].metadata;
    expect(metadata).toMatchObject({
      synopsis: "Antes",
      status: "final",
      customKey: "intacto",
    });
  });

  it("propagates IPC failures instead of reporting success", async () => {
    const { api } = setup({
      ok: false,
      error: { code: "NOT_FOUND", message: "No encontrado." },
    });

    await expect(
      saveDocumentMetadata(api, makeNode(), { status: "revision" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("saveBinderTitle", () => {
  it("rejects an empty title without calling IPC", async () => {
    const { api, updateBinderNode } = setup();

    await expect(saveBinderTitle(api, makeNode(), "   ")).rejects.toThrow(
      "El título es obligatorio.",
    );
    expect(updateBinderNode).not.toHaveBeenCalled();
  });

  it("saves the trimmed title", async () => {
    const { api, updateBinderNode } = setup();

    const updated = await saveBinderTitle(api, makeNode(), "  Capítulo 1 ");

    expect(updateBinderNode).toHaveBeenCalledWith({
      nodeId: NODE_ID,
      title: "Capítulo 1",
    });
    expect(updated.title).toBe("Capítulo 1");
  });
});
