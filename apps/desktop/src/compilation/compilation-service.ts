import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createDocxBuffer, createEpubArchive } from "@shakespeare/infra";
import {
  ApplicationError,
  buildDocxModel,
  buildEpubFiles,
  buildManuscript,
  buildPrintHtml,
  renderMarkdownChapters,
  renderMarkdownDocument,
  toCompilationPreview,
  type BinderNodeRepository,
  type Manuscript,
  type ProjectRepository,
} from "@shakespeare/domain";
import type {
  CompilationExportResult,
  CompilationFormat,
  CompilationPreview,
  CompilationProgress,
  CompilationProgressStage,
  ExportCompilationRequest,
  PreviewCompilationRequest,
} from "@shakespeare/shared";

export interface CompilationDependencies {
  readonly projects: ProjectRepository;
  readonly binderNodes: BinderNodeRepository;
  readonly renderPdf: (html: string) => Promise<Buffer>;
}

export interface CompilationExportContext {
  /** Resolves to null when the user cancels the native save dialog. */
  readonly chooseFile: (
    suggestedName: string,
    format: CompilationFormat,
  ) => Promise<string | null>;
  /** Resolves to null when the user cancels the native directory dialog. */
  readonly chooseDirectory: () => Promise<string | null>;
  readonly reportProgress: (progress: CompilationProgress) => void;
}

type Report = (
  stage: CompilationProgressStage,
  completed: number,
  total: number,
) => void;

interface OutputFile {
  readonly path: string;
  readonly data: Buffer | string;
}

const FORMAT_EXTENSIONS: Record<CompilationFormat, string> = {
  epub: "epub",
  pdf: "pdf",
  docx: "docx",
  markdown: "md",
};

const INVALID_FILE_NAME_CHARACTERS = new Set([
  "<",
  ">",
  ":",
  '"',
  "/",
  "\\",
  "|",
  "?",
  "*",
]);

export class CompilationService {
  constructor(private readonly dependencies: CompilationDependencies) {}

  preview(request: PreviewCompilationRequest): CompilationPreview {
    const { project, manuscript } = this.loadManuscript(
      request.projectId,
      request.nodeIds,
    );
    return toCompilationPreview(manuscript, project.name);
  }

  async exportCompilation(
    request: ExportCompilationRequest,
    context: CompilationExportContext,
  ): Promise<CompilationExportResult> {
    const report: Report = (stage, completed, total) =>
      context.reportProgress({
        operationId: request.operationId,
        stage,
        completed,
        total,
      });

    report("preparing", 0, 1);
    const { project, manuscript } = this.loadManuscript(
      request.projectId,
      request.nodeIds,
    );

    const perChapter =
      request.format === "markdown" && request.markdownLayout === "per-chapter";
    const destination = perChapter
      ? await context.chooseDirectory()
      : await context.chooseFile(
          `${sanitizeFileName(request.metadata.title)}.${FORMAT_EXTENSIONS[request.format]}`,
          request.format,
        );
    if (destination === null) {
      return { status: "cancelled" };
    }

    const outputs: OutputFile[] = perChapter
      ? renderChapterFiles(manuscript, destination, report)
      : [
          {
            path: withExtension(destination, FORMAT_EXTENSIONS[request.format]),
            data: await this.renderSingleFile(
              request,
              manuscript,
              project.id,
              report,
            ),
          },
        ];

    const filePaths = await writeOutputs(outputs, report);
    report("done", filePaths.length, filePaths.length);
    return { status: "saved", filePaths };
  }

  private loadManuscript(
    projectId: string,
    nodeIds: readonly string[] | undefined,
  ): { project: { id: string; name: string }; manuscript: Manuscript } {
    const project = this.dependencies.projects.findById(projectId);
    if (!project) {
      throw new ApplicationError("NOT_FOUND", "El proyecto no existe.");
    }

    // better-sqlite3 is synchronous, so reading the nodes here captures one consistent state.
    const nodes = this.dependencies.binderNodes.findByProjectId(projectId);
    const manuscript = buildManuscript(
      nodeIds === undefined ? { nodes } : { nodes, nodeIds },
    );
    return { project, manuscript };
  }

  private async renderSingleFile(
    request: ExportCompilationRequest,
    manuscript: Manuscript,
    projectId: string,
    report: Report,
  ): Promise<Buffer | string> {
    const { metadata } = request;
    report("rendering", 0, 1);
    await yieldToEventLoop();

    switch (request.format) {
      case "epub": {
        const files = buildEpubFiles(manuscript, metadata, {
          identifier: projectId,
          modifiedAt: new Date().toISOString(),
        });
        report("packaging", 0, 1);
        await yieldToEventLoop();
        return createEpubArchive(files);
      }
      case "docx": {
        const model = buildDocxModel(manuscript, metadata);
        report("packaging", 0, 1);
        await yieldToEventLoop();
        return createDocxBuffer(model);
      }
      case "pdf": {
        const html = buildPrintHtml(manuscript, metadata);
        report("packaging", 0, 1);
        return this.dependencies.renderPdf(html);
      }
      case "markdown":
        return renderMarkdownDocument(manuscript, metadata);
    }
  }
}

function renderChapterFiles(
  manuscript: Manuscript,
  directory: string,
  report: Report,
): OutputFile[] {
  report("rendering", 0, 1);
  return renderMarkdownChapters(manuscript).map((file) => ({
    path: join(directory, file.fileName),
    data: file.content,
  }));
}

async function writeOutputs(
  outputs: readonly OutputFile[],
  report: Report,
): Promise<string[]> {
  const filePaths: string[] = [];
  for (const [index, output] of outputs.entries()) {
    report("writing", index, outputs.length);
    try {
      await writeFile(output.path, output.data);
    } catch {
      throw new ApplicationError(
        "INVALID_OPERATION",
        "No se pudo guardar el archivo en la ubicación elegida.",
      );
    }
    filePaths.push(output.path);
    await yieldToEventLoop();
  }
  return filePaths;
}

export function sanitizeFileName(title: string): string {
  const cleaned = Array.from(title)
    .filter(
      (character) =>
        character.charCodeAt(0) >= 0x20 &&
        !INVALID_FILE_NAME_CHARACTERS.has(character),
    )
    .join("")
    .trim();
  return cleaned.length > 0 ? cleaned : "manuscrito";
}

function withExtension(path: string, extension: string): string {
  return path.toLowerCase().endsWith(`.${extension}`)
    ? path
    : `${path}.${extension}`;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}
