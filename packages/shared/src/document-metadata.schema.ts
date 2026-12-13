import { z } from "zod";
import { RichTextContentStringSchema } from "./rich-text.schema.js";

export const MAX_DOCUMENT_SYNOPSIS_LENGTH = 2000;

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
});

export type DocumentStatus = z.infer<typeof DocumentStatusSchema>;
export type DocumentLabelColor = z.infer<typeof DocumentLabelColorSchema>;
export type DocumentMetadata = z.infer<typeof DocumentMetadataSchema>;
