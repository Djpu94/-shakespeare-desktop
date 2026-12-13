import { copyFile, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  serializeRichTextContent,
  type BinderNode,
  type CompilationFormat,
  type CompilationMetadata,
  type CompilationProgress,
  type ExportCompilationRequest,
  type RichTextDocument,
} from "@shakespeare/shared";
import type {
  BinderNodeRepository,
  ProjectRepository,
} from "@shakespeare/domain";
import {
  CompilationService,
  sanitizeFileName,
  type CompilationExportContext,
} from "./compilation-service.js";

const PROJECT_ID = "10000000-0000-4000-8000-000000000001";
const OPERATION_ID = "30000000-0000-4000-8000-000000000001";
const NOW = "2024-05-01T10:00:00.000Z";
const METADATA: CompilationMetadata = {
  title: "Mi novela",
  author: "Ana Pérez",
  language: "es",
};

function id(index: number): string {
  return `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function paragraph(text: string): RichTextDocument {
  return {
    version: 1,
    blocks: [
      { type: "paragraph", content: [{ type: "text", text, marks: [] }] },
    ],
  };
}

function node(
  index: number,
  overrides: Partial<BinderNode> & Pick<BinderNode, "kind" | "title">,
): BinderNode {
  const content =
    overrides.kind === "folder"
      ? null
      : serializeRichTextContent(paragraph(`Texto de ${overrides.title}`));
  return {
    id: id(index),
    projectId: PROJECT_ID,
    parentId: null,
    position: 0,
    content,
    metadata: {},
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function sampleNodes(): BinderNode[] {
  return [
    node(1, { kind: "folder", title: "Parte I", position: 0 }),
    node(2, { kind: "scene", title: "Escena 2", parentId: id(1), position: 1 }),
    node(3, { kind: "scene", title: "Escena 1", parentId: id(1), position: 0 }),
    node(4, { kind: "scene", title: "Vacío", position: 1, content: null }),
    node(5, { kind: "character", title: "Personaje", position: 2 }),
  ];
}

function fakeProjects(): ProjectRepository {
  return {
    findById: (projectId: string) =>
      projectId === PROJECT_ID
        ? {
            id: PROJECT_ID,
            name: "Mi novela",
            mode: "novel",
            createdAt: NOW,
            updatedAt: NOW,
          }
        : null,
  } as unknown as ProjectRepository;
}

function fakeBinderNodes(nodes: BinderNode[]): BinderNodeRepository {
  return {
    findByProjectId: () => nodes,
  } as unknown as BinderNodeRepository;
}

function request(
  format: CompilationFormat,
  overrides: Partial<ExportCompilationRequest> = {},
): ExportCompilationRequest {
  return {
    projectId: PROJECT_ID,
    format,
    metadata: METADATA,
    operationId: OPERATION_ID,
    ...overrides,
  } as ExportCompilationRequest;
}

function captureError(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the action to throw");
}

function contextFor(
  outputDirectory: string,
  reportProgress: (progress: CompilationProgress) => void = () => undefined,
): CompilationExportContext {
  return {
    chooseFile: vi.fn(async (suggestedName: string) =>
      join(outputDirectory, suggestedName),
    ),
    chooseDirectory: vi.fn(async () => outputDirectory),
    reportProgress,
  };
}

describe("CompilationService", () => {
  let workDir: string;
  let service: CompilationService;
  const renderPdf = vi.fn<(html: string) => Promise<Buffer>>(async () =>
    Buffer.from("%PDF-1.4 prueba"),
  );

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), "shakespeare-compilation-"));
    renderPdf.mockClear();
    service = new CompilationService({
      projects: fakeProjects(),
      binderNodes: fakeBinderNodes(sampleNodes()),
      renderPdf,
    });
  });

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  it("previews only the selected nodes in hierarchical order", () => {
    const preview = service.preview({
      projectId: PROJECT_ID,
      nodeIds: [id(2), id(3), id(5)],
    });

    expect(preview.chapterCount).toBe(2);
    expect(preview.entries.map((entry) => entry.title)).toEqual([
      "Parte I",
      "Escena 1",
      "Escena 2",
    ]);
  });

  it("reports NOT_FOUND for an unknown project", () => {
    expect(
      captureError(() => service.preview({ projectId: id(99) })),
    ).toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects a selection with no content to compile", () => {
    expect(
      captureError(() =>
        service.preview({ projectId: PROJECT_ID, nodeIds: [id(4)] }),
      ),
    ).toMatchObject({ code: "INVALID_OPERATION" });
  });

  it("writes a structurally valid EPUB 3 package with navigation", async () => {
    const result = await service.exportCompilation(
      request("epub"),
      contextFor(workDir),
    );

    expect(result.status).toBe("saved");
    if (result.status !== "saved") return;
    const [filePath] = result.filePaths;
    const bytes = await readFile(filePath!);
    expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK");
    // The mimetype entry is stored uncompressed, so its name and value are readable.
    expect(bytes.includes("application/epub+zip")).toBe(true);
    expect(bytes.includes("META-INF/container.xml")).toBe(true);
    expect(bytes.includes("nav.xhtml")).toBe(true);

    const artifactsDir = process.env.COMPILATION_ARTIFACTS_DIR;
    if (artifactsDir) {
      await copyFile(filePath!, join(artifactsDir, "compilation-sample.epub"));
    }
  });

  it("writes a DOCX package containing the document body", async () => {
    const result = await service.exportCompilation(
      request("docx"),
      contextFor(workDir),
    );

    expect(result.status).toBe("saved");
    if (result.status !== "saved") return;
    const bytes = await readFile(result.filePaths[0]!);
    expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK");
    expect(bytes.includes("word/document.xml")).toBe(true);
  });

  it("writes one consolidated Markdown file with the title and ordered chapters", async () => {
    const result = await service.exportCompilation(
      request("markdown"),
      contextFor(workDir),
    );

    expect(result.status).toBe("saved");
    if (result.status !== "saved") return;
    const markdown = await readFile(result.filePaths[0]!, "utf8");
    expect(result.filePaths[0]!.endsWith(".md")).toBe(true);
    expect(markdown.indexOf("Escena 1")).toBeLessThan(
      markdown.indexOf("Escena 2"),
    );
    expect(markdown).toContain("Texto de Escena 1");
    expect(markdown).not.toContain("Personaje");
  });

  it("writes one Markdown file per chapter into the chosen directory", async () => {
    const result = await service.exportCompilation(
      request("markdown", { markdownLayout: "per-chapter" }),
      contextFor(workDir),
    );

    expect(result.status).toBe("saved");
    if (result.status !== "saved") return;
    expect(result.filePaths).toHaveLength(2);
    const names = (await readdir(workDir)).filter((name) =>
      name.endsWith(".md"),
    );
    expect(names).toHaveLength(2);
  });

  it("renders PDF through the privileged renderer with the print HTML", async () => {
    const result = await service.exportCompilation(
      request("pdf"),
      contextFor(workDir),
    );

    expect(result.status).toBe("saved");
    expect(renderPdf).toHaveBeenCalledTimes(1);
    const html = renderPdf.mock.calls[0]?.[0] ?? "";
    expect(html).toContain("Escena 1");
    if (result.status !== "saved") return;
    const bytes = await readFile(result.filePaths[0]!);
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("returns cancelled without writing when the save dialog is dismissed", async () => {
    const context: CompilationExportContext = {
      chooseFile: async () => null,
      chooseDirectory: async () => null,
      reportProgress: () => undefined,
    };

    const result = await service.exportCompilation(request("epub"), context);

    expect(result).toEqual({ status: "cancelled" });
    expect(await readdir(workDir)).toEqual([]);
  });

  it("reports progress stages ending in done", async () => {
    const stages: string[] = [];

    await service.exportCompilation(
      request("markdown"),
      contextFor(workDir, (progress) => stages.push(progress.stage)),
    );

    expect(stages[0]).toBe("preparing");
    expect(stages.at(-1)).toBe("done");
  });

  it("surfaces a safe INVALID_OPERATION error when the file cannot be written", async () => {
    const context = contextFor(join(workDir, "no-existe"));

    await expect(
      service.exportCompilation(request("markdown"), context),
    ).rejects.toMatchObject({
      code: "INVALID_OPERATION",
      message: "No se pudo guardar el archivo en la ubicación elegida.",
    });
  });

  it("sanitizes file names taken from the title", () => {
    expect(sanitizeFileName('Mi: novela/"final"?')).toBe("Mi novelafinal");
    expect(sanitizeFileName("   ")).toBe("manuscrito");
  });
});
