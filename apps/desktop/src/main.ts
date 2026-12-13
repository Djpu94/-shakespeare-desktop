import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  type FileFilter,
  type IpcMainInvokeEvent,
  type OpenDialogOptions,
} from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ApplicationError } from "@shakespeare/domain";
import {
  SqliteBinderNodeRepository,
  SqliteBinderSearchRepository,
  SqliteDocumentSnapshotRepository,
  SqliteNovelAssistantRepository,
  SqliteProjectRepository,
  openDatabase,
} from "@shakespeare/infra";
import {
  AppHealthRequestSchema,
  AppHealthResponseSchema,
  ApplicationErrorSchema,
  BinderNodeListSchema,
  BinderNodeIdRequestSchema,
  BinderNodeSchema,
  BinderSearchRequestSchema,
  BinderSearchResultListSchema,
  CompilationExportResultSchema,
  CompilationPreviewSchema,
  CompilationProgressSchema,
  type CompilationFormat,
  ExportCompilationRequestSchema,
  PreviewCompilationRequestSchema,
  CreateAutomaticDocumentSnapshotSchema,
  CreateBinderNodeSchema,
  CreateManualDocumentSnapshotSchema,
  CreateProjectSchema,
  DocumentSnapshotDetailSchema,
  DocumentSnapshotIdRequestSchema,
  DocumentSnapshotListSchema,
  DocumentSnapshotNodeRequestSchema,
  DocumentSnapshotSchema,
  EmptyRequestSchema,
  FlushBinderContentRequestSchema,
  FlushBinderMetadataRequestSchema,
  GenerateNovelStructureRequestSchema,
  GetNovelAssistantRequestSchema,
  IPC_CHANNELS,
  MoveBinderNodeSchema,
  NovelAssistantProgressSchema,
  NovelStructureGenerationResultSchema,
  NovelStructureNodeSchema,
  NullableDocumentSnapshotSchema,
  PreviewNovelStructureRequestSchema,
  ProjectListSchema,
  ProjectIdRequestSchema,
  ProjectSchema,
  SaveNovelAssistantRequestSchema,
  UpdateBinderNodeSchema,
  UpdateProjectSchema,
  VoidResponseSchema,
} from "@shakespeare/shared";
import type { IpcResult } from "@shakespeare/shared";
import { planNovelStructure } from "@shakespeare/domain";
import {
  CompilationService,
  sanitizeFileName,
} from "./compilation/compilation-service.js";
import { renderPdfFromHtml } from "./compilation/render-pdf.js";

const currentDirectory = dirname(fileURLToPath(import.meta.url));

interface RuntimeSchema<Output> {
  parse(input: unknown): Output;
}

function invalidRequestResult(): IpcResult<never> {
  return {
    ok: false,
    error: ApplicationErrorSchema.parse({
      code: "VALIDATION_ERROR",
      message: "The request is invalid.",
    }),
  };
}

function failureResult(channel: string, error: unknown): IpcResult<never> {
  if (error instanceof ApplicationError) {
    return {
      ok: false,
      error: ApplicationErrorSchema.parse({
        code: error.code,
        message:
          error.code === "INTERNAL_ERROR"
            ? "An unexpected error occurred."
            : error.message,
      }),
    };
  }

  process.stderr.write(
    `${JSON.stringify({
      level: "error",
      event: "ipc.unexpected_error",
      channel,
      errorName: error instanceof Error ? error.name : "UnknownError",
    })}\n`,
  );
  return {
    ok: false,
    error: ApplicationErrorSchema.parse({
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred.",
    }),
  };
}

function executeIpcCall<Request, Response>(
  channel: string,
  requestSchema: RuntimeSchema<Request>,
  responseSchema: RuntimeSchema<Response>,
  operation: (request: Request) => Response,
  input: unknown,
): IpcResult<Response> {
  let request: Request;
  try {
    request = requestSchema.parse(input);
  } catch {
    return invalidRequestResult();
  }

  try {
    return {
      ok: true,
      value: responseSchema.parse(operation(request)),
    };
  } catch (error) {
    return failureResult(channel, error);
  }
}

async function executeAsyncIpcCall<Request, Response>(
  channel: string,
  requestSchema: RuntimeSchema<Request>,
  responseSchema: RuntimeSchema<Response>,
  operation: (request: Request) => Promise<Response>,
  input: unknown,
): Promise<IpcResult<Response>> {
  let request: Request;
  try {
    request = requestSchema.parse(input);
  } catch {
    return invalidRequestResult();
  }

  try {
    return {
      ok: true,
      value: responseSchema.parse(await operation(request)),
    };
  } catch (error) {
    return failureResult(channel, error);
  }
}

function handleIpc<Request, Response>(
  channel: string,
  requestSchema: RuntimeSchema<Request>,
  responseSchema: RuntimeSchema<Response>,
  operation: (request: Request) => Response,
): void {
  ipcMain.handle(channel, (_event, input: unknown) =>
    executeIpcCall(channel, requestSchema, responseSchema, operation, input),
  );
}

/** For long operations (e.g. compilation) that must not block IPC or the renderer. */
function handleAsyncIpc<Request, Response>(
  channel: string,
  requestSchema: RuntimeSchema<Request>,
  responseSchema: RuntimeSchema<Response>,
  operation: (request: Request, event: IpcMainInvokeEvent) => Promise<Response>,
): void {
  ipcMain.handle(channel, (event, input: unknown) =>
    executeAsyncIpcCall(
      channel,
      requestSchema,
      responseSchema,
      (request) => operation(request, event),
      input,
    ),
  );
}

const COMPILATION_FILTERS: Record<CompilationFormat, FileFilter[]> = {
  epub: [{ name: "EPUB", extensions: ["epub"] }],
  pdf: [{ name: "PDF", extensions: ["pdf"] }],
  docx: [{ name: "Word", extensions: ["docx"] }],
  markdown: [{ name: "Markdown", extensions: ["md"] }],
};

async function chooseCompilationFile(
  parent: BrowserWindow | null,
  suggestedName: string,
  format: CompilationFormat,
): Promise<string | null> {
  const options = {
    title: "Guardar compilación",
    defaultPath: sanitizeFileName(suggestedName),
    filters: COMPILATION_FILTERS[format],
  };
  const result = parent
    ? await dialog.showSaveDialog(parent, options)
    : await dialog.showSaveDialog(options);
  return result.canceled || !result.filePath ? null : result.filePath;
}

async function chooseCompilationDirectory(
  parent: BrowserWindow | null,
): Promise<string | null> {
  const options: OpenDialogOptions = {
    title: "Elegir carpeta para los capítulos",
    properties: ["openDirectory", "createDirectory"],
  };
  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);
  return result.canceled ? null : (result.filePaths[0] ?? null);
}

/**
 * Synchronous IPC used only by the renderer `beforeunload` path. SQLite writes
 * are synchronous, so returning the result through `event.returnValue` lets the
 * window close only after the pending document is safely persisted.
 */
function handleSyncIpc<Request, Response>(
  channel: string,
  requestSchema: RuntimeSchema<Request>,
  responseSchema: RuntimeSchema<Response>,
  operation: (request: Request) => Response,
): void {
  ipcMain.on(channel, (event, input: unknown) => {
    event.returnValue = executeIpcCall(
      channel,
      requestSchema,
      responseSchema,
      operation,
      input,
    );
  });
}

function registerIpcHandlers(
  projectRepository: SqliteProjectRepository,
  binderNodeRepository: SqliteBinderNodeRepository,
  snapshotRepository: SqliteDocumentSnapshotRepository,
  searchRepository: SqliteBinderSearchRepository,
  novelAssistantRepository: SqliteNovelAssistantRepository,
  compilationService: CompilationService,
): void {
  handleIpc(
    IPC_CHANNELS.getAppHealth,
    AppHealthRequestSchema,
    AppHealthResponseSchema,
    () => ({ status: "ok", appVersion: app.getVersion() }),
  );
  handleIpc(
    IPC_CHANNELS.createProject,
    CreateProjectSchema,
    ProjectSchema,
    (input) => projectRepository.create(input),
  );
  handleIpc(
    IPC_CHANNELS.getProject,
    ProjectIdRequestSchema,
    ProjectSchema.nullable(),
    ({ projectId }) => projectRepository.findById(projectId) ?? null,
  );
  handleIpc(
    IPC_CHANNELS.listProjects,
    EmptyRequestSchema,
    ProjectListSchema,
    () => projectRepository.findAll(),
  );
  handleIpc(
    IPC_CHANNELS.updateProject,
    UpdateProjectSchema,
    ProjectSchema,
    (input) => projectRepository.update(input),
  );
  handleIpc(
    IPC_CHANNELS.deleteProject,
    ProjectIdRequestSchema,
    VoidResponseSchema,
    ({ projectId }) => projectRepository.delete(projectId),
  );
  handleIpc(
    IPC_CHANNELS.createBinderNode,
    CreateBinderNodeSchema,
    BinderNodeSchema,
    (input) => binderNodeRepository.create(input),
  );
  handleIpc(
    IPC_CHANNELS.listBinderNodes,
    ProjectIdRequestSchema,
    BinderNodeListSchema,
    ({ projectId }) => binderNodeRepository.findByProjectId(projectId),
  );
  handleIpc(
    IPC_CHANNELS.updateBinderNode,
    UpdateBinderNodeSchema,
    BinderNodeSchema,
    (input) => binderNodeRepository.update(input),
  );
  handleIpc(
    IPC_CHANNELS.deleteBinderNode,
    BinderNodeIdRequestSchema,
    VoidResponseSchema,
    ({ nodeId }) => binderNodeRepository.delete(nodeId),
  );
  handleIpc(
    IPC_CHANNELS.moveBinderNode,
    MoveBinderNodeSchema,
    BinderNodeSchema,
    (input) => binderNodeRepository.move(input),
  );
  handleSyncIpc(
    IPC_CHANNELS.flushBinderContent,
    FlushBinderContentRequestSchema,
    BinderNodeSchema,
    ({ nodeId, content }) => binderNodeRepository.update({ nodeId, content }),
  );
  handleSyncIpc(
    IPC_CHANNELS.flushBinderMetadata,
    FlushBinderMetadataRequestSchema,
    BinderNodeSchema,
    ({ nodeId, metadata }) => binderNodeRepository.update({ nodeId, metadata }),
  );
  handleIpc(
    IPC_CHANNELS.createDocumentSnapshot,
    CreateManualDocumentSnapshotSchema,
    DocumentSnapshotSchema,
    (input) => snapshotRepository.createManual(input),
  );
  handleIpc(
    IPC_CHANNELS.createAutomaticDocumentSnapshot,
    CreateAutomaticDocumentSnapshotSchema,
    NullableDocumentSnapshotSchema,
    (input) => snapshotRepository.createAutomatic(input),
  );
  handleIpc(
    IPC_CHANNELS.listDocumentSnapshots,
    DocumentSnapshotNodeRequestSchema,
    DocumentSnapshotListSchema,
    ({ nodeId }) => snapshotRepository.list(nodeId),
  );
  handleIpc(
    IPC_CHANNELS.getDocumentSnapshot,
    DocumentSnapshotIdRequestSchema,
    DocumentSnapshotDetailSchema,
    ({ snapshotId }) => snapshotRepository.get(snapshotId),
  );
  handleIpc(
    IPC_CHANNELS.searchBinderNodes,
    BinderSearchRequestSchema,
    BinderSearchResultListSchema,
    (input) => searchRepository.search(input),
  );
  handleIpc(
    IPC_CHANNELS.restoreDocumentSnapshot,
    DocumentSnapshotIdRequestSchema,
    BinderNodeSchema,
    ({ snapshotId }) => snapshotRepository.restore(snapshotId),
  );
  handleIpc(
    IPC_CHANNELS.getNovelAssistant,
    GetNovelAssistantRequestSchema,
    NovelAssistantProgressSchema,
    ({ projectId }) => novelAssistantRepository.get(projectId),
  );
  handleIpc(
    IPC_CHANNELS.saveNovelAssistant,
    SaveNovelAssistantRequestSchema,
    NovelAssistantProgressSchema,
    (input) => novelAssistantRepository.save(input),
  );
  handleIpc(
    IPC_CHANNELS.previewNovelStructure,
    PreviewNovelStructureRequestSchema,
    NovelStructureNodeSchema,
    ({ answers }) => planNovelStructure(answers),
  );
  handleIpc(
    IPC_CHANNELS.generateNovelStructure,
    GenerateNovelStructureRequestSchema,
    NovelStructureGenerationResultSchema,
    ({ projectId, answers }) =>
      novelAssistantRepository.generateStructure({
        projectId,
        answers,
        structure: planNovelStructure(answers),
      }),
  );
  handleIpc(
    IPC_CHANNELS.previewCompilation,
    PreviewCompilationRequestSchema,
    CompilationPreviewSchema,
    (input) => compilationService.preview(input),
  );
  handleAsyncIpc(
    IPC_CHANNELS.exportCompilation,
    ExportCompilationRequestSchema,
    CompilationExportResultSchema,
    (input, event) => {
      const parent = BrowserWindow.fromWebContents(event.sender);
      return compilationService.exportCompilation(input, {
        chooseFile: (suggestedName, format) =>
          chooseCompilationFile(parent, suggestedName, format),
        chooseDirectory: () => chooseCompilationDirectory(parent),
        reportProgress: (progress) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send(
              IPC_CHANNELS.compilationProgress,
              CompilationProgressSchema.parse(progress),
            );
          }
        },
      });
    },
  );
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: join(currentDirectory, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const rendererUrl = process.env.SHAKESPEARE_RENDERER_URL;
  if (rendererUrl) {
    void window.loadURL(rendererUrl);
  } else {
    void window.loadFile(join(currentDirectory, "renderer", "index.html"));
  }
}

app
  .whenReady()
  .then(() => {
    const database = openDatabase(
      join(app.getPath("userData"), "shakespeare.db"),
    );
    const binderNodeRepository = new SqliteBinderNodeRepository(database);
    const projectRepository = new SqliteProjectRepository(database);
    registerIpcHandlers(
      projectRepository,
      binderNodeRepository,
      new SqliteDocumentSnapshotRepository(database, binderNodeRepository),
      new SqliteBinderSearchRepository(database),
      new SqliteNovelAssistantRepository(database, binderNodeRepository),
      new CompilationService({
        projects: projectRepository,
        binderNodes: binderNodeRepository,
        renderPdf: renderPdfFromHtml,
      }),
    );
    createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  })
  .catch((error: unknown) => {
    process.stderr.write(
      `${JSON.stringify({
        level: "error",
        event: "application.startup_failed",
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorMessage: error instanceof Error ? error.message : String(error),
      })}\n`,
    );
    dialog.showErrorBox(
      "No se pudo iniciar Shakespeare",
      "No se pudo inicializar el almacenamiento local de la aplicación.",
    );
    app.quit();
  });

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
