import { z } from "zod";
import { DocumentMetadataSchema } from "./document-metadata.schema.js";
import { ProjectIdSchema } from "./project.schema.js";
import { RichTextContentStringSchema } from "./rich-text.schema.js";

export const BinderNodeIdSchema = z.uuid();

/**
 * Document bodies use the versioned rich-text contract. `BinderNodeSchema`
 * still accepts any string so documents written by earlier versions (plain
 * text) remain readable; every write that crosses the IPC boundary is
 * validated with this schema instead.
 */
export const BinderContentInputSchema = RichTextContentStringSchema.nullable();
export const BinderContentStringSchema = RichTextContentStringSchema;
export const BinderNodeKindSchema = z.enum([
  "folder",
  "scene",
  "document",
  "character",
  "location",
  "research",
  "plot",
]);
export const NodeMetadataSchema = z.record(z.string(), z.json());

/**
 * Metadata written through IPC must also satisfy the inspector contract for
 * the keys it owns (synopsis, status, label color, notes).
 */
export const NodeMetadataInputSchema = NodeMetadataSchema.superRefine(
  (metadata, context) => {
    const result = DocumentMetadataSchema.safeParse(metadata);
    if (!result.success) {
      for (const issue of result.error.issues) {
        context.addIssue({
          code: "custom",
          message: issue.message,
          path: issue.path,
        });
      }
    }
  },
);

export const BinderNodeSchema = z
  .object({
    id: BinderNodeIdSchema,
    projectId: ProjectIdSchema,
    parentId: BinderNodeIdSchema.nullable(),
    kind: BinderNodeKindSchema,
    title: z.string().trim().min(1).max(200),
    position: z.number().int().nonnegative(),
    content: z.string().nullable(),
    metadata: NodeMetadataSchema,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict()
  .refine((node) => node.kind !== "folder" || node.content === null);

export const CreateBinderNodeSchema = z
  .object({
    projectId: ProjectIdSchema,
    parentId: BinderNodeIdSchema.nullable(),
    kind: BinderNodeKindSchema,
    title: z.string().trim().min(1).max(200),
    content: BinderContentInputSchema,
    metadata: NodeMetadataInputSchema,
  })
  .strict()
  .refine((node) => node.kind !== "folder" || node.content === null);

export const UpdateBinderNodeSchema = z
  .object({
    nodeId: BinderNodeIdSchema,
    title: z.string().trim().min(1).max(200).optional(),
    content: BinderContentInputSchema.optional(),
    metadata: NodeMetadataInputSchema.optional(),
  })
  .strict()
  .refine(
    (input) =>
      input.title !== undefined ||
      input.content !== undefined ||
      input.metadata !== undefined,
  );

export const MoveBinderNodeSchema = z
  .object({
    nodeId: BinderNodeIdSchema,
    parentId: BinderNodeIdSchema.nullable(),
    position: z.number().int().nonnegative(),
  })
  .strict();

export type BinderNode = z.infer<typeof BinderNodeSchema>;
export type BinderNodeKind = z.infer<typeof BinderNodeKindSchema>;
export type CreateBinderNodeInput = z.infer<typeof CreateBinderNodeSchema>;
export type UpdateBinderNodeInput = z.infer<typeof UpdateBinderNodeSchema>;
export type MoveBinderNodeInput = z.infer<typeof MoveBinderNodeSchema>;
