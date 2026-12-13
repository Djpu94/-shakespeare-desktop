import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import type {
  BinderNodeRepository,
  ProjectRepository,
} from "@shakespeare/domain";
import type { BinderNode, CompilationFormat } from "@shakespeare/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CompilationService } from "./compilation-service.js";

const PROJECT_ID = "10000000-0000-4000-8000-000000000001";
const OPERATION_ID = "30000000-0000-4000-8000-000000000001";
const ARTIFACTS_DIR = process.env.COMPILATION_ARTIFACTS_DIR;

describe("Compilation exports", () => {
  let workDir: string;

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), "shakespeare-export-"));
  });

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  async function exportSample(format: CompilationFormat) {
    const node: BinderNode = {
      id: "20000000-0000-4000-8000-000000000001",
      projectId: PROJECT_ID,
      parentId: null,
      position: 0,
      kind: "scene",
      title: "Chapter one",
      content: "A sample manuscript.",
      metadata: {},
      createdAt: "2024-05-01T10:00:00.000Z",
      updatedAt: "2024-05-01T10:00:00.000Z",
    };
    const service = new CompilationService({
      projects: {
        findById: () => ({ id: PROJECT_ID, name: "Sample", mode: "novel" }),
      } as unknown as ProjectRepository,
      binderNodes: {
        findByProjectId: () => [node],
      } as unknown as BinderNodeRepository,
      renderPdf: async (html) => {
        const browser = await chromium.launch();
        try {
          const page = await browser.newPage();
          await page.setContent(html);
          return await page.pdf();
        } finally {
          await browser.close();
        }
      },
    });
    const path = join(workDir, `compilation-sample.${format}`);
    const result = await service.exportCompilation(
      {
        projectId: PROJECT_ID,
        operationId: OPERATION_ID,
        format,
        metadata: { title: "Sample", author: "Author", language: "en" },
        markdownLayout: "single",
      },
      {
        chooseFile: async () => path,
        chooseDirectory: async () => workDir,
        reportProgress: () => undefined,
      },
    );
    expect(result.status).toBe("saved");
    const bytes = await readFile(path);
    if (ARTIFACTS_DIR) {
      await copyFile(path, join(ARTIFACTS_DIR, `compilation-sample.${format}`));
    }
    return bytes;
  }

  it("exports a DOCX package", async () => {
    const bytes = await exportSample("docx");
    expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK");
    expect(bytes.includes("word/document.xml")).toBe(true);
  });

  it.skipIf(!ARTIFACTS_DIR)("exports a PDF using Chromium", async () => {
    const bytes = await exportSample("pdf");
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });
});
