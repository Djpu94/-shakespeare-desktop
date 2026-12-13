import type {
  CompilationMetadata,
  RichTextBlock,
  RichTextInline,
} from "@shakespeare/shared";
import {
  offsetHeadingLevel,
  type Manuscript,
  type ManuscriptHeadingLevel,
} from "./manuscript.js";

/** Neutral model so the domain stays independent of the `docx` package. */
export interface DocxRun {
  readonly text: string;
  readonly bold: boolean;
  readonly italics: boolean;
  readonly underline: boolean;
  readonly code: boolean;
  readonly lineBreak: boolean;
}

export type DocxBlock =
  | { readonly type: "title"; readonly text: string }
  | {
      readonly type: "heading";
      readonly level: ManuscriptHeadingLevel;
      readonly runs: readonly DocxRun[];
    }
  | { readonly type: "paragraph"; readonly runs: readonly DocxRun[] }
  | { readonly type: "quote"; readonly runs: readonly DocxRun[] }
  | {
      readonly type: "list";
      readonly ordered: boolean;
      readonly items: readonly (readonly DocxRun[])[];
    }
  | { readonly type: "code"; readonly text: string }
  | { readonly type: "pageBreak" };

export interface DocxDocumentModel {
  readonly title: string;
  readonly author: string;
  readonly language: string;
  readonly blocks: readonly DocxBlock[];
}

/** Title page first, then sections and chapters in manuscript order; each chapter starts on a new page. */
export function buildDocxModel(
  manuscript: Manuscript,
  metadata: CompilationMetadata,
): DocxDocumentModel {
  const blocks: DocxBlock[] = [{ type: "title", text: metadata.title }];
  if (metadata.author.length > 0) {
    blocks.push({ type: "paragraph", runs: [plainRun(metadata.author)] });
  }
  blocks.push({ type: "pageBreak" });

  for (const entry of manuscript.entries) {
    if (entry.kind === "section") {
      blocks.push({
        type: "heading",
        level: entry.headingLevel,
        runs: [plainRun(entry.title)],
      });
      continue;
    }

    if (blocks[blocks.length - 1]?.type !== "pageBreak") {
      blocks.push({ type: "pageBreak" });
    }
    blocks.push({
      type: "heading",
      level: entry.headingLevel,
      runs: [plainRun(entry.title)],
    });
    for (const block of entry.document.blocks) {
      blocks.push(richBlockToDocx(block, entry.headingLevel));
    }
  }

  return {
    title: metadata.title,
    author: metadata.author,
    language: metadata.language,
    blocks,
  };
}

function richBlockToDocx(
  block: RichTextBlock,
  chapterLevel: ManuscriptHeadingLevel,
): DocxBlock {
  switch (block.type) {
    case "paragraph":
      return { type: "paragraph", runs: inlinesToRuns(block.content) };
    case "heading":
      return {
        type: "heading",
        level: offsetHeadingLevel(chapterLevel, block.level),
        runs: inlinesToRuns(block.content),
      };
    case "blockquote":
      return { type: "quote", runs: inlinesToRuns(block.content) };
    case "bulletList":
      return {
        type: "list",
        ordered: false,
        items: block.items.map(inlinesToRuns),
      };
    case "orderedList":
      return {
        type: "list",
        ordered: true,
        items: block.items.map(inlinesToRuns),
      };
    case "codeBlock":
      return { type: "code", text: block.text };
  }
}

function inlinesToRuns(inlines: readonly RichTextInline[]): DocxRun[] {
  return inlines.map((inline) => {
    if (inline.type === "hardBreak") {
      return { ...plainRun(""), lineBreak: true };
    }
    return {
      text: inline.text,
      bold: inline.marks.includes("bold"),
      italics: inline.marks.includes("italic"),
      underline: inline.marks.includes("underline"),
      code: inline.marks.includes("code"),
      lineBreak: false,
    };
  });
}

function plainRun(text: string): DocxRun {
  return {
    text,
    bold: false,
    italics: false,
    underline: false,
    code: false,
    lineBreak: false,
  };
}
