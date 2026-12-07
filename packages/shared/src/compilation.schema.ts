import { z } from "zod";
import { BinderNodeIdSchema } from "./binder-node.schema.js";
import { ProjectIdSchema } from "./project.schema.js";

export const COMPILATION_FORMATS = ["epub", "pdf", "docx", "markdown"] as const;
export const CompilationFormatSchema = z.enum(COMPILATION_FORMATS);
export const MarkdownLayoutSchema = z.enum(["single", "per-chapter"]);
export const COMPILATION_PROGRESS_STAGES = [
  "preparing",
  "rendering",
  "packaging",
  "writing",
  "done",
] as const;
export const CompilationProgressStageSchema = z.enum(
  COMPILATION_PROGRESS_STAGES,
);

export const MAX_COMPILATION_NODE_IDS = 5_000;
export const MAX_COMPILATION_TITLE_LENGTH = 200;
export const MAX_COMPILATION_AUTHOR_LENGTH = 200;

export const CompilationMetadataSchema = z
  .object({
    title: z.string().trim().min(1).max(MAX_COMPILATION_TITLE_LENGTH),
    author: z.string().trim().max(MAX_COMPILATION_AUTHOR_LENGTH).default(""),
    language: z
      .string()
      .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$/, {
        message: "Language must be a BCP 47 tag such as es or en-GB.",
      }),
  })
  .strict();

/** `nodeIds` omitted means the whole manuscript; an explicit list selects subtrees. */
export const CompilationSelectionSchema = z
  .object({
    projectId: ProjectIdSchema,
    nodeIds: z
      .array(BinderNodeIdSchema)
      .max(MAX_COMPILATION_NODE_IDS)
      .optional(),
  })
  .strict();

export const PreviewCompilationRequestSchema = CompilationSelectionSchema;

export const ExportCompilationRequestSchema = z
  .object({
    projectId: ProjectIdSchema,
    nodeIds: z
      .array(BinderNodeIdSchema)
      .max(MAX_COMPILATION_NODE_IDS)
      .optional(),
    format: CompilationFormatSchema,
    metadata: CompilationMetadataSchema,
    markdownLayout: MarkdownLayoutSchema.default("single"),
    operationId: z.uuid(),
  })
  .strict();

export const CompilationPreviewEntrySchema = z
  .object({
    nodeId: BinderNodeIdSchema,
    kind: z.enum(["section", "chapter"]),
    title: z.string().min(1),
    depth: z.number().int().nonnegative(),
    headingLevel: z.number().int().min(1).max(6),
    wordCount: z.number().int().nonnegative(),
  })
  .strict();

export const CompilationPreviewSchema = z
  .object({
    title: z.string().min(1),
    chapterCount: z.number().int().nonnegative(),
    wordCount: z.number().int().nonnegative(),
    entries: z.array(CompilationPreviewEntrySchema),
  })
  .strict();

export const CompilationExportResultSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("saved"),
      filePaths: z.array(z.string().min(1)).min(1),
    })
    .strict(),
  z.object({ status: z.literal("cancelled") }).strict(),
]);

export const CompilationProgressSchema = z
  .object({
    operationId: z.uuid(),
    stage: CompilationProgressStageSchema,
    completed: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  })
  .strict();

export type CompilationFormat = z.infer<typeof CompilationFormatSchema>;
export type MarkdownLayout = z.infer<typeof MarkdownLayoutSchema>;
export type CompilationMetadata = z.infer<typeof CompilationMetadataSchema>;
export type CompilationSelection = z.infer<typeof CompilationSelectionSchema>;
export type PreviewCompilationRequest = z.infer<
  typeof PreviewCompilationRequestSchema
>;
export type ExportCompilationRequest = z.infer<
  typeof ExportCompilationRequestSchema
>;
export type CompilationPreview = z.infer<typeof CompilationPreviewSchema>;
export type CompilationPreviewEntry = z.infer<
  typeof CompilationPreviewEntrySchema
>;
export type CompilationExportResult = z.infer<
  typeof CompilationExportResultSchema
>;
export type CompilationProgress = z.infer<typeof CompilationProgressSchema>;
export type CompilationProgressStage = z.infer<
  typeof CompilationProgressStageSchema
>;
