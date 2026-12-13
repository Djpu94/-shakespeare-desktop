import { z } from "zod";
import {
  BinderContentStringSchema,
  BinderNodeIdSchema,
  BinderNodeSchema,
  NodeMetadataInputSchema,
  type BinderNode,
  type CreateBinderNodeInput,
  type MoveBinderNodeInput,
  type UpdateBinderNodeInput,
} from "./binder-node.schema.js";
import {
  ProjectIdSchema,
  ProjectSchema,
  type CreateProjectInput,
  type Project,
  type UpdateProjectInput,
} from "./project.schema.js";
import {
  type BinderSearchRequest,
  type BinderSearchResult,
} from "./binder-search.schema.js";
import {
  DocumentSnapshotIdSchema,
  type CreateAutomaticDocumentSnapshotInput,
  type CreateManualDocumentSnapshotInput,
  type DocumentSnapshot,
  type DocumentSnapshotDetail,
} from "./document-snapshot.schema.js";
import {
  type CompilationExportResult,
  type CompilationPreview,
  type CompilationProgress,
  type ExportCompilationRequest,
  type PreviewCompilationRequest,
} from "./compilation.schema.js";
import {
  type NovelAssistantAnswers,
  type NovelAssistantProgress,
  type NovelStructureGenerationResult,
  type NovelStructureNode,
} from "./novel-assistant.schema.js";
import type { UpdateStatus } from "./update.schema.js";

export const IPC_CHANNELS = {
  getAppHealth: "app:get-health",
  createProject: "project:create",
  getProject: "project:get",
  listProjects: "project:list",
  updateProject: "project:update",
  deleteProject: "project:delete",
  createBinderNode: "binder-node:create",
  listBinderNodes: "binder-node:list",
  updateBinderNode: "binder-node:update",
  deleteBinderNode: "binder-node:delete",
  moveBinderNode: "binder-node:move",
  flushBinderContent: "binder-node:flush-content",
  flushBinderMetadata: "binder-node:flush-metadata",
  createDocumentSnapshot: "document-snapshot:create",
  createAutomaticDocumentSnapshot: "document-snapshot:create-automatic",
  listDocumentSnapshots: "document-snapshot:list",
  getDocumentSnapshot: "document-snapshot:get",
  restoreDocumentSnapshot: "document-snapshot:restore",
  searchBinderNodes: "binder-node:search",
  getNovelAssistant: "novel-assistant:get",
  saveNovelAssistant: "novel-assistant:save",
  previewNovelStructure: "novel-assistant:preview",
  generateNovelStructure: "novel-assistant:generate",
  previewCompilation: "compilation:preview",
  exportCompilation: "compilation:export",
  compilationProgress: "compilation:progress",
  getUpdateStatus: "update:get-status",
  downloadUpdate: "update:download",
  installUpdate: "update:install",
  updateStatus: "update:status",
} as const;

export const AppHealthRequestSchema = z.object({}).strict();
export const EmptyRequestSchema = z.object({}).strict();

export const AppHealthResponseSchema = z
  .object({
    status: z.literal("ok"),
    appVersion: z.string().min(1),
  })
  .strict();

export const ApplicationErrorSchema = z
  .object({
    code: z
      .string()
      .regex(/^[A-Z][A-Z0-9_]*$/)
      .max(100),
    message: z.string().trim().min(1).max(500),
  })
  .strict();

export const IpcResultSchema = <T extends z.ZodType>(valueSchema: T) =>
  z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), value: valueSchema }).strict(),
    z.object({ ok: z.literal(false), error: ApplicationErrorSchema }).strict(),
  ]);

export type IpcResult<T> =
  { ok: true; value: T } | { ok: false; error: ApplicationError };

export const ProjectIdRequestSchema = z
  .object({ projectId: ProjectIdSchema })
  .strict();
export const BinderNodeIdRequestSchema = z
  .object({ nodeId: z.uuid() })
  .strict();
export const FlushBinderContentRequestSchema = z
  .object({
    nodeId: BinderNodeIdSchema,
    content: BinderContentStringSchema,
  })
  .strict();
export const FlushBinderMetadataRequestSchema = z
  .object({
    nodeId: BinderNodeIdSchema,
    metadata: NodeMetadataInputSchema,
  })
  .strict();
export const ProjectListSchema = z.array(ProjectSchema);
export const BinderNodeListSchema = z.array(BinderNodeSchema);
export const VoidResponseSchema = z.void();
export const DocumentSnapshotIdRequestSchema = z
  .object({ snapshotId: DocumentSnapshotIdSchema })
  .strict();
export const DocumentSnapshotNodeRequestSchema = z
  .object({ nodeId: BinderNodeIdSchema })
  .strict();

export type AppHealthResponse = z.infer<typeof AppHealthResponseSchema>;
export type ApplicationError = z.infer<typeof ApplicationErrorSchema>;
export type FlushBinderContentInput = z.infer<
  typeof FlushBinderContentRequestSchema
>;
export type FlushBinderMetadataInput = z.infer<
  typeof FlushBinderMetadataRequestSchema
>;

export interface ShakespeareApi {
  getAppHealth(): Promise<IpcResult<AppHealthResponse>>;
  createProject(input: CreateProjectInput): Promise<IpcResult<Project>>;
  getProject(projectId: string): Promise<IpcResult<Project | null>>;
  listProjects(): Promise<IpcResult<Project[]>>;
  updateProject(input: UpdateProjectInput): Promise<IpcResult<Project>>;
  deleteProject(projectId: string): Promise<IpcResult<void>>;
  createBinderNode(
    input: CreateBinderNodeInput,
  ): Promise<IpcResult<BinderNode>>;
  listBinderNodes(projectId: string): Promise<IpcResult<BinderNode[]>>;
  updateBinderNode(
    input: UpdateBinderNodeInput,
  ): Promise<IpcResult<BinderNode>>;
  deleteBinderNode(nodeId: string): Promise<IpcResult<void>>;
  moveBinderNode(input: MoveBinderNodeInput): Promise<IpcResult<BinderNode>>;
  /**
   * Synchronous last-resort flush used by the renderer `beforeunload` handler.
   * SQLite writes are synchronous in the main process, so this guarantees the
   * pending document is persisted before the window is destroyed.
   */
  flushBinderContent(input: FlushBinderContentInput): IpcResult<BinderNode>;
  /** Synchronous counterpart of `updateBinderNode` for inspector metadata on `beforeunload`. */
  flushBinderMetadata(input: FlushBinderMetadataInput): IpcResult<BinderNode>;
  createDocumentSnapshot(
    input: CreateManualDocumentSnapshotInput,
  ): Promise<IpcResult<DocumentSnapshot>>;
  /** Resolves with `null` when nothing changed since the latest snapshot. */
  createAutomaticDocumentSnapshot(
    input: CreateAutomaticDocumentSnapshotInput,
  ): Promise<IpcResult<DocumentSnapshot | null>>;
  listDocumentSnapshots(nodeId: string): Promise<IpcResult<DocumentSnapshot[]>>;
  getDocumentSnapshot(
    snapshotId: string,
  ): Promise<IpcResult<DocumentSnapshotDetail>>;
  restoreDocumentSnapshot(snapshotId: string): Promise<IpcResult<BinderNode>>;
  /** Full-text search over titles, content, synopses and notes of one project. */
  searchBinderNodes(
    input: BinderSearchRequest,
  ): Promise<IpcResult<BinderSearchResult[]>>;
  /** Returns saved assistant progress, or the initial state when none exists. */
  getNovelAssistant(
    projectId: string,
  ): Promise<IpcResult<NovelAssistantProgress>>;
  saveNovelAssistant(input: {
    projectId: string;
    currentStep: number;
    answers: NovelAssistantAnswers;
  }): Promise<IpcResult<NovelAssistantProgress>>;
  /** Builds the structure that would be created. Nothing is persisted. */
  previewNovelStructure(
    answers: NovelAssistantAnswers,
  ): Promise<IpcResult<NovelStructureNode>>;
  /** Creates the whole structure atomically; fails if it was already generated. */
  generateNovelStructure(input: {
    projectId: string;
    answers: NovelAssistantAnswers;
  }): Promise<IpcResult<NovelStructureGenerationResult>>;
  /** Builds the outline that an export would produce. Nothing is written. */
  previewCompilation(
    input: PreviewCompilationRequest,
  ): Promise<IpcResult<CompilationPreview>>;
  /** Shows a native save dialog, then renders and writes the chosen format. */
  exportCompilation(
    input: ExportCompilationRequest,
  ): Promise<IpcResult<CompilationExportResult>>;
  /** Subscribes to progress of compilation exports. Returns an unsubscribe function. */
  onCompilationProgress(
    listener: (progress: CompilationProgress) => void,
  ): () => void;
  /** Current state of the auto-updater. Never throws; failures are reported as `error` state. */
  getUpdateStatus(): Promise<IpcResult<UpdateStatus>>;
  /** Starts downloading an available update. Only runs after explicit user action. */
  downloadUpdate(): Promise<IpcResult<UpdateStatus>>;
  /** Quits the app and installs a downloaded update. Only runs after explicit user action. */
  installUpdate(): Promise<IpcResult<void>>;
  /** Subscribes to updater status changes. Returns an unsubscribe function. */
  onUpdateStatus(listener: (status: UpdateStatus) => void): () => void;
}
