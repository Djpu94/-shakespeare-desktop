import { z } from "zod";
import { BinderNodeIdSchema } from "./binder-node.schema.js";

export const MAX_DOCUMENT_SNAPSHOTS_PER_NODE = 50;

export const DocumentSnapshotIdSchema = z.uuid();

export const DocumentSnapshotTriggerSchema = z.enum([
  "manual",
  "explicit-save",
  "scene-close",
  "pre-restore",
]);

export const DocumentSnapshotNameSchema = z.string().trim().min(1).max(200);

export const DocumentSnapshotSchema = z
  .object({
    id: DocumentSnapshotIdSchema,
    nodeId: BinderNodeIdSchema,
    name: DocumentSnapshotNameSchema,
    trigger: DocumentSnapshotTriggerSchema,
    createdAt: z.iso.datetime(),
  })
  .strict();

/** Reads mirror `BinderNodeSchema`, so snapshots of legacy plain-text documents stay previewable. */
export const DocumentSnapshotDetailSchema = DocumentSnapshotSchema.extend({
  content: z.string().nullable(),
}).strict();

export const CreateManualDocumentSnapshotSchema = z
  .object({
    nodeId: BinderNodeIdSchema,
    name: DocumentSnapshotNameSchema,
  })
  .strict();

export const CreateAutomaticDocumentSnapshotSchema = z
  .object({
    nodeId: BinderNodeIdSchema,
    trigger: z.enum(["explicit-save", "scene-close"]),
  })
  .strict();

export const DocumentSnapshotListSchema = z.array(DocumentSnapshotSchema);
export const NullableDocumentSnapshotSchema = DocumentSnapshotSchema.nullable();

export type DocumentSnapshot = z.infer<typeof DocumentSnapshotSchema>;
export type DocumentSnapshotDetail = z.infer<
  typeof DocumentSnapshotDetailSchema
>;
export type DocumentSnapshotTrigger = z.infer<
  typeof DocumentSnapshotTriggerSchema
>;
export type CreateManualDocumentSnapshotInput = z.infer<
  typeof CreateManualDocumentSnapshotSchema
>;
export type CreateAutomaticDocumentSnapshotInput = z.infer<
  typeof CreateAutomaticDocumentSnapshotSchema
>;
