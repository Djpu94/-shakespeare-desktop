import { z } from "zod";
import { RichTextContentStringSchema } from "./rich-text.schema.js";

export const MAX_DOCUMENT_SYNOPSIS_LENGTH = 2000;
export const MAX_DOCUMENT_TAG_LENGTH = 40;
export const MAX_DOCUMENT_TAGS = 20;

export const DocumentTagsSchema = z
  .array(z.string().trim().min(1).max(MAX_DOCUMENT_TAG_LENGTH))
  .max(MAX_DOCUMENT_TAGS)
  .superRefine((tags, context) => {
    const unique = new Set(tags.map((tag) => tag.toLocaleLowerCase()));
    if (unique.size !== tags.length) {
      context.addIssue({
        code: "custom",
        message: "Las etiquetas no pueden repetirse.",
      });
    }
  });

export const DOCUMENT_STATUSES = ["draft", "revision", "final"] as const;
export const DocumentStatusSchema = z.enum(DOCUMENT_STATUSES);

export const DOCUMENT_LABEL_COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "gray",
] as const;
export const DocumentLabelColorSchema = z.enum(DOCUMENT_LABEL_COLORS);

/**
 * Inspector fields stored inside `BinderNode.metadata`. The object is loose so
 * unknown keys written by other features survive validation untouched.
 */
export const DocumentMetadataSchema = z.looseObject({
  synopsis: z.string().max(MAX_DOCUMENT_SYNOPSIS_LENGTH).optional(),
  status: DocumentStatusSchema.optional(),
  labelColor: DocumentLabelColorSchema.nullable().optional(),
  notes: RichTextContentStringSchema.nullable().optional(),
  tags: DocumentTagsSchema.optional(),
});

export type DocumentStatus = z.infer<typeof DocumentStatusSchema>;
export type DocumentLabelColor = z.infer<typeof DocumentLabelColorSchema>;
export type DocumentMetadata = z.infer<typeof DocumentMetadataSchema>;
