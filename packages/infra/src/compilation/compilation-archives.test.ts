import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import type { DocxDocumentModel, DocxRun, EpubFile } from "@shakespeare/domain";
import { createDocxBuffer } from "./create-docx-buffer.js";
import { createEpubArchive } from "./create-epub-archive.js";

const EPUB_FILES: EpubFile[] = [
  { path: "mimetype", content: "application/epub+zip" },
  { path: "META-INF/container.xml", content: "<container/>" },
  { path: "OEBPS/content.opf", content: "<package/>" },
];

const DOCX_MODEL: DocxDocumentModel = {
  title: "Mi novela",
  author: "Ana Pérez",
  language: "es",
  blocks: [
    { type: "title", text: "Mi novela" },
    { type: "pageBreak" },
    { type: "heading", level: 1, runs: [plain("Parte I")] },
    { type: "heading", level: 2, runs: [plain("Escena 1")] },
    { type: "paragraph", runs: [{ ...plain("Texto en negrita"), bold: true }] },
    {
      type: "list",
      ordered: true,
      items: [[plain("Primero")], [plain("Segundo")]],
    },
  ],
};

function plain(text: string): DocxRun {
  return {
    text,
    bold: false,
    italics: false,
    underline: false,
    code: false,
    lineBreak: false,
  };
}

describe("createEpubArchive", () => {
  it("stores mimetype first and without compression", async () => {
    const buffer = await createEpubArchive(EPUB_FILES);

    // ZIP local file header: filename starts at byte 30; compression method is uint16 at offset 8.
    expect(buffer.subarray(30, 30 + "mimetype".length).toString("utf8")).toBe(
      "mimetype",
    );
    expect(buffer.readUInt16LE(8)).toBe(0);

    const zip = await JSZip.loadAsync(buffer);
    expect(Object.keys(zip.files)[0]).toBe("mimetype");
    expect(await zip.file("mimetype")?.async("string")).toBe(
      "application/epub+zip",
    );
    expect(await zip.file("OEBPS/content.opf")?.async("string")).toBe(
      "<package/>",
    );
  });
});

describe("createDocxBuffer", () => {
  it("writes headings, page breaks and numbered lists into word/document.xml", async () => {
    const buffer = await createDocxBuffer(DOCX_MODEL);
    const zip = await JSZip.loadAsync(buffer);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";

    expect(xml).toContain('w:val="Heading1"');
    expect(xml).toContain('w:val="Heading2"');
    expect(xml).toContain('w:val="Title"');
    expect(xml).toContain('w:type="page"');
    expect(xml).toContain("<w:b/>");
    expect(xml).toContain("Primero");
    expect(xml).toContain("Segundo");
  });
});
