import { describe, expect, it } from "vitest";
import {
  serializeRichTextContent,
  type BinderNode,
  type CompilationMetadata,
  type RichTextDocument,
} from "@shakespeare/shared";
import { ApplicationError } from "../application-error.js";
import { buildDocxModel } from "./docx-model.js";
import { buildEpubFiles } from "./epub.js";
import { buildManuscript, toCompilationPreview } from "./manuscript.js";
import { renderMarkdownChapters, renderMarkdownDocument } from "./markdown.js";
import { buildPrintHtml } from "./print-html.js";

function expectApplicationError(action: () => unknown, code: string): void {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(ApplicationError);
    expect((error as ApplicationError).code).toBe(code);
    return;
  }
  throw new Error(`Expected ApplicationError ${code}`);
}

const PROJECT_ID = "10000000-0000-4000-8000-000000000001";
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

/**
 * Tree: Parte I (folder, pos 0) > [Escena 2 (pos 1), Escena 1 (pos 0)]
 *       Vacío (scene without content, pos 1)
 *       Parte II (folder, pos 2) > Capítulo final (document, pos 0)
 *       Personaje (character, pos 3)
 */
function sampleNodes(): BinderNode[] {
  return [
    node(1, { kind: "folder", title: "Parte I", position: 0 }),
    node(2, { kind: "scene", title: "Escena 2", parentId: id(1), position: 1 }),
    node(3, { kind: "scene", title: "Escena 1", parentId: id(1), position: 0 }),
    node(4, { kind: "scene", title: "Vacío", position: 1, content: null }),
    node(5, { kind: "folder", title: "Parte II", position: 2 }),
    node(6, {
      kind: "document",
      title: "Capítulo final",
      parentId: id(5),
      position: 0,
    }),
    node(7, { kind: "character", title: "Personaje", position: 3 }),
  ];
}

describe("buildManuscript", () => {
  it("keeps hierarchical order and skips empty scenes and research nodes", () => {
    const manuscript = buildManuscript({ nodes: sampleNodes() });

    expect(
      manuscript.entries.map((entry) => [entry.kind, entry.title]),
    ).toEqual([
      ["section", "Parte I"],
      ["chapter", "Escena 1"],
      ["chapter", "Escena 2"],
      ["section", "Parte II"],
      ["chapter", "Capítulo final"],
    ]);
    expect(manuscript.chapterCount).toBe(3);
  });

  it("includes a parent heading only when it has selected content", () => {
    const manuscript = buildManuscript({
      nodes: sampleNodes(),
      nodeIds: [id(2), id(6)],
    });

    expect(manuscript.entries.map((entry) => entry.title)).toEqual([
      "Parte I",
      "Escena 2",
      "Parte II",
      "Capítulo final",
    ]);
  });

  it("maps depth to heading levels and offsets inner rich-text headings", () => {
    const nodes = [
      node(1, { kind: "folder", title: "Parte" }),
      node(2, {
        kind: "scene",
        title: "Escena",
        parentId: id(1),
        content: serializeRichTextContent({
          version: 1,
          blocks: [
            {
              type: "heading",
              level: 2,
              content: [{ type: "text", text: "Subapartado", marks: [] }],
            },
          ],
        }),
      }),
    ];

    const manuscript = buildManuscript({ nodes });
    const [section, chapter] = manuscript.entries;

    expect(section?.headingLevel).toBe(1);
    expect(chapter?.headingLevel).toBe(2);
    expect(
      toCompilationPreview(manuscript, "Mi novela").entries[1],
    ).toMatchObject({
      kind: "chapter",
      depth: 1,
      headingLevel: 2,
    });
  });

  it("rejects unknown node ids, empty selections and corrupt content", () => {
    expectApplicationError(
      () => buildManuscript({ nodes: sampleNodes(), nodeIds: [id(99)] }),
      "NOT_FOUND",
    );
    expectApplicationError(
      () => buildManuscript({ nodes: sampleNodes(), nodeIds: [id(4), id(7)] }),
      "INVALID_OPERATION",
    );

    const corrupt = [
      node(1, {
        kind: "scene",
        title: "Dañada",
        content: '{"version":1,"blocks":"no es una lista"}',
      }),
    ];
    expectApplicationError(
      () => buildManuscript({ nodes: corrupt }),
      "INVALID_OPERATION",
    );
  });
});

describe("format transforms", () => {
  const manuscript = buildManuscript({ nodes: sampleNodes() });

  it("renders a consolidated Markdown file with escaped text", () => {
    const markdown = renderMarkdownDocument(manuscript, METADATA);

    expect(markdown.startsWith("# Mi novela\n\n*Ana Pérez*\n\n# Parte I")).toBe(
      true,
    );
    expect(markdown.indexOf("## Escena 1")).toBeLessThan(
      markdown.indexOf("## Escena 2"),
    );
    expect(markdown).toContain("Texto de Escena 1");
  });

  it("renders one Markdown file per chapter with ASCII slugs", () => {
    const files = renderMarkdownChapters(manuscript);

    expect(files.map((file) => file.fileName)).toEqual([
      "01-escena-1.md",
      "02-escena-2.md",
      "03-capitulo-final.md",
    ]);
    expect(files[0]?.content.startsWith("## Escena 1")).toBe(true);
  });

  it("builds an EPUB 3 package with mimetype first and nested navigation", () => {
    const files = buildEpubFiles(manuscript, METADATA, {
      identifier: "30000000-0000-4000-8000-000000000001",
      modifiedAt: NOW,
    });
    const paths = files.map((file) => file.path);
    const opf =
      files.find((file) => file.path === "OEBPS/content.opf")?.content ?? "";
    const nav =
      files.find((file) => file.path === "OEBPS/nav.xhtml")?.content ?? "";

    expect(paths[0]).toBe("mimetype");
    expect(files[0]?.content).toBe("application/epub+zip");
    expect(paths).toContain("META-INF/container.xml");
    expect(opf).toContain('properties="nav"');
    expect(opf).toContain("<dc:language>es</dc:language>");
    expect(opf).toContain(
      '<meta property="dcterms:modified">2024-05-01T10:00:00Z</meta>',
    );
    expect(opf.match(/<itemref /g)).toHaveLength(manuscript.entries.length);
    expect(nav).toMatch(/<a href="page-001\.xhtml">Parte I<\/a><ol>/);
  });

  it("renders print HTML without scripts and with chapter page breaks", () => {
    const html = buildPrintHtml(manuscript, METADATA);

    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('class="chapter"');
    expect(html).toContain("size: A4");
  });

  it("maps the manuscript to a DOCX model with chapter page breaks", () => {
    const model = buildDocxModel(manuscript, METADATA);
    const headings = model.blocks.filter((block) => block.type === "heading");

    expect(
      headings.map((block) => (block.type === "heading" ? block.level : 0)),
    ).toEqual([1, 2, 2, 1, 2]);
    expect(
      model.blocks.filter((block) => block.type === "pageBreak"),
    ).toHaveLength(4);
  });

  it("builds an empty-content-safe preview from the manuscript", () => {
    const preview = toCompilationPreview(manuscript, "Mi novela");
    expect(preview).toMatchObject({ title: "Mi novela", chapterCount: 3 });
    expect(preview.wordCount).toBe(manuscript.wordCount);
  });
});
