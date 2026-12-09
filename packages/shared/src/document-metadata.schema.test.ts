import { describe, expect, it } from "vitest";
import {
  CreateBinderNodeSchema,
  DocumentMetadataSchema,
  MAX_DOCUMENT_SYNOPSIS_LENGTH,
  UpdateBinderNodeSchema,
} from "./index.js";

const nodeId = "11111111-1111-4111-8111-111111111111";

describe("document metadata contract", () => {
  it("accepts inspector fields and keeps unknown keys from other features", () => {
    const parsed = DocumentMetadataSchema.parse({
      synopsis: "Una sinopsis",
      status: "revision",
      labelColor: "blue",
      notes: null,
      customKey: { nested: true },
    });

    expect(parsed).toMatchObject({
      status: "revision",
      customKey: { nested: true },
    });
  });

  it("accepts bounded, unique tags", () => {
    expect(
      DocumentMetadataSchema.safeParse({ tags: ["Protagonista", "Villano"] })
        .success,
    ).toBe(true);
  });

  it("rejects duplicate case-insensitive tags and blank tags", () => {
    expect(
      DocumentMetadataSchema.safeParse({ tags: ["Héroe", "héroe"] }).success,
    ).toBe(false);
    expect(DocumentMetadataSchema.safeParse({ tags: ["   "] }).success).toBe(
      false,
    );
  });

  it("rejects non-array tags and more than the maximum tag count", () => {
    expect(DocumentMetadataSchema.safeParse({ tags: "uno" }).success).toBe(
      false,
    );
    const tooMany = Array.from({ length: 21 }, (_, index) => `t${index}`);
    expect(DocumentMetadataSchema.safeParse({ tags: tooMany }).success).toBe(
      false,
    );
  });

  it("rejects unknown statuses, label colors, and oversized synopses", () => {
    expect(
      DocumentMetadataSchema.safeParse({ status: "archived" }).success,
    ).toBe(false);
    expect(
      DocumentMetadataSchema.safeParse({ labelColor: "#ff0000" }).success,
    ).toBe(false);
    expect(
      DocumentMetadataSchema.safeParse({
        synopsis: "a".repeat(MAX_DOCUMENT_SYNOPSIS_LENGTH + 1),
      }).success,
    ).toBe(false);
  });

  it("validates inspector keys at the binder update boundary", () => {
    expect(
      UpdateBinderNodeSchema.safeParse({
        nodeId,
        metadata: { status: "final" },
      }).success,
    ).toBe(true);
    expect(
      UpdateBinderNodeSchema.safeParse({
        nodeId,
        metadata: { status: "archived" },
      }).success,
    ).toBe(false);
  });

  it("validates inspector keys when creating a binder node", () => {
    const base = {
      projectId: "22222222-2222-4222-8222-222222222222",
      parentId: null,
      kind: "document",
      title: "Capítulo 1",
      content: null,
    };

    expect(
      CreateBinderNodeSchema.safeParse({
        ...base,
        metadata: { labelColor: "green" },
      }).success,
    ).toBe(true);
    expect(
      CreateBinderNodeSchema.safeParse({
        ...base,
        metadata: { labelColor: "pink" },
      }).success,
    ).toBe(false);
  });
});
