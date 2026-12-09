import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import JSZip from "jszip";
import { SaxesParser } from "saxes";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  serializeRichTextContent,
  type BinderNode,
  type CompilationFormat,
  type ExportCompilationRequest,
  type RichTextDocument,
} from "@shakespeare/shared";
import type {
  BinderNodeRepository,
  ProjectRepository,
} from "@shakespeare/domain";
import {
  CompilationService,
  type CompilationExportContext,
} from "./compilation-service.js";

const PROJECT_ID = "10000000-0000-4000-8000-000000000001";
const NOW = "2024-05-01T10:00:00.000Z";
const SCENE_TEXT = "Texto de la escena de muestra";

function paragraph(text: string): RichTextDocument {
  return {
    version: 1,
    blocks: [
      { type: "paragraph", content: [{ type: "text", text, marks: [] }] },
    ],
  };
}

const sampleNode: BinderNode = {
  id: "20000000-0000-4000-8000-000000000001",
  projectId: PROJECT_ID,
  parentId: null,
  position: 0,
  kind: "scene",
  title: "Escena 1",
  content: serializeRichTextContent(paragraph(SCENE_TEXT)),
  metadata: {},
  createdAt: NOW,
  updatedAt: NOW,
} as BinderNode;

const projects = {
  findById: (projectId: string) =>
    projectId === PROJECT_ID
      ? {
          id: PROJECT_ID,
          name: "Muestra",
          mode: "novel",
          createdAt: NOW,
          updatedAt: NOW,
        }
      : null,
} as unknown as ProjectRepository;

const binderNodes = {
  findByProjectId: () => [sampleNode],
} as unknown as BinderNodeRepository;

/** Renders the compiled HTML with headless Chromium, the same engine family Electron prints with. */
async function renderPdfWithChromium(html: string): Promise<Buffer> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    return await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
    });
  } finally {
    await browser.close();
  }
}

function assertWellFormedXml(xml: string, name: string): void {
  const parser = new SaxesParser();
  parser.on("error", (error) => {
    throw new Error(`${name} is not well-formed XML: ${error.message}`);
  });
  parser.write(xml).close();
}

describe("compilation export samples", () => {
  let workDir: string;
  let service: CompilationService;

  beforeAll(async () => {
    workDir = await mkdtemp(join(tmpdir(), "shakespeare-samples-"));
    service = new CompilationService({
      projects,
      binderNodes,
      renderPdf: renderPdfWithChromium,
    });
  });

  afterAll(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  async function exportSample(format: CompilationFormat): Promise<string> {
    const context: CompilationExportContext = {
      chooseFile: async (suggestedName: string) => join(workDir, suggestedName),
      chooseDirectory: async () => workDir,
      reportProgress: () => undefined,
    };
    const request = {
      projectId: PROJECT_ID,
      format,
      metadata: { title: "Muestra", author: "Autor de prueba", language: "es" },
      operationId: "30000000-0000-4000-8000-000000000001",
    } as ExportCompilationRequest;

    const result = await service.exportCompilation(request, context);
    expect(result.status).toBe("saved");
    if (result.status !== "saved") throw new Error("Export was not saved");
    return result.filePaths[0]!;
  }

  async function keepArtifact(filePath: string, name: string): Promise<void> {
    const artifactsDir = process.env.COMPILATION_ARTIFACTS_DIR;
    if (artifactsDir) {
      await copyFile(filePath, join(artifactsDir, name));
    }
  }

  it("produces a DOCX whose zip and XML parts are valid and contain the body", async () => {
    const filePath = await exportSample("docx");
    await keepArtifact(filePath, "compilation-sample.docx");

    const zip = await JSZip.loadAsync(await readFile(filePath));
    const documentXml = await zip.file("word/document.xml")?.async("string");
    expect(documentXml).toBeDefined();
    assertWellFormedXml(documentXml!, "word/document.xml");
    expect(documentXml).toContain(SCENE_TEXT);

    const contentTypes = await zip.file("[Content_Types].xml")?.async("string");
    expect(contentTypes).toBeDefined();
    assertWellFormedXml(contentTypes!, "[Content_Types].xml");
  });

  it("produces a PDF with a valid header, EOF marker and at least one page", async () => {
    const filePath = await exportSample("pdf");
    await keepArtifact(filePath, "compilation-sample.pdf");

    const bytes = await readFile(filePath);
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(bytes.subarray(-64).toString("latin1")).toContain("%%EOF");
    const pageCount =
      bytes.toString("latin1").match(/\/Type\s*\/Page(?!s)/g)?.length ?? 0;
    expect(pageCount).toBeGreaterThanOrEqual(1);
  });
});
