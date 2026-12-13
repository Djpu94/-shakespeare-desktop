import type {
  CompilationMetadata,
  RichTextBlock,
  RichTextInline,
  RichTextMark,
} from "@shakespeare/shared";
import {
  offsetHeadingLevel,
  type Manuscript,
  type ManuscriptChapter,
  type ManuscriptHeadingLevel,
} from "./manuscript.js";

export interface MarkdownFile {
  readonly fileName: string;
  readonly content: string;
}

const MARKDOWN_SPECIALS = /([\\`*_[\]<>#])/g;

export function escapeMarkdown(value: string): string {
  return value.replace(MARKDOWN_SPECIALS, "\\$1");
}

/** Consolidated manuscript: one document with the title, then sections and chapters in order. */
export function renderMarkdownDocument(
  manuscript: Manuscript,
  metadata: CompilationMetadata,
): string {
  const parts = [`# ${escapeMarkdown(metadata.title)}`];
  if (metadata.author.length > 0) {
    parts.push(`*${escapeMarkdown(metadata.author)}*`);
  }

  for (const entry of manuscript.entries) {
    parts.push(
      headingMarkdown(entry.headingLevel, escapeMarkdown(entry.title)),
    );
    if (entry.kind === "chapter") {
      parts.push(renderChapterBodyMarkdown(entry));
    }
  }

  return `${parts.join("\n\n")}\n`;
}

/** One file per chapter, numbered by manuscript order. Sections are not emitted as files. */
export function renderMarkdownChapters(manuscript: Manuscript): MarkdownFile[] {
  const chapters = manuscript.entries.filter(
    (entry): entry is ManuscriptChapter => entry.kind === "chapter",
  );

  return chapters.map((chapter, index) => {
    const number = String(index + 1).padStart(2, "0");
    const content = [
      headingMarkdown(chapter.headingLevel, escapeMarkdown(chapter.title)),
      renderChapterBodyMarkdown(chapter),
    ].join("\n\n");
    return {
      fileName: `${number}-${slugify(chapter.title)}.md`,
      content: `${content}\n`,
    };
  });
}

function headingMarkdown(
  level: ManuscriptHeadingLevel,
  markdownText: string,
): string {
  return `${"#".repeat(level)} ${markdownText}`;
}

function renderChapterBodyMarkdown(chapter: ManuscriptChapter): string {
  return chapter.document.blocks
    .map((block) => renderBlockMarkdown(block, chapter.headingLevel))
    .join("\n\n");
}

function renderBlockMarkdown(
  block: RichTextBlock,
  chapterLevel: ManuscriptHeadingLevel,
): string {
  switch (block.type) {
    case "paragraph":
      return renderInlineMarkdown(block.content);
    case "heading": {
      const level = offsetHeadingLevel(chapterLevel, block.level);
      return headingMarkdown(level, renderInlineMarkdown(block.content, true));
    }
    case "blockquote":
      return renderInlineMarkdown(block.content)
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    case "bulletList":
      return block.items
        .map((item) => listItemMarkdown("- ", renderInlineMarkdown(item)))
        .join("\n");
    case "orderedList":
      return block.items
        .map((item, index) =>
          listItemMarkdown(`${index + 1}. `, renderInlineMarkdown(item)),
        )
        .join("\n");
    case "codeBlock": {
      const fence = "`".repeat(Math.max(3, longestBacktickRun(block.text) + 1));
      return `${fence}\n${block.text}\n${fence}`;
    }
  }
}

function listItemMarkdown(marker: string, text: string): string {
  const indent = " ".repeat(marker.length);
  return `${marker}${text.split("\n").join(`\n${indent}`)}`;
}

function longestBacktickRun(text: string): number {
  const runs = text.match(/`+/g) ?? [];
  return runs.reduce((longest, run) => Math.max(longest, run.length), 0);
}

/** Inline rendering; `plainHeading` drops emphasis, which a heading already implies. */
function renderInlineMarkdown(
  inlines: readonly RichTextInline[],
  plainHeading = false,
): string {
  return inlines
    .map((inline) => {
      if (inline.type === "hardBreak") {
        return "  \n";
      }
      return renderTextRun(inline.text, plainHeading ? [] : inline.marks);
    })
    .join("");
}

function renderTextRun(text: string, marks: readonly RichTextMark[]): string {
  if (marks.includes("code")) {
    return `\`${text.replace(/`/g, "\\`")}\``;
  }

  const leading = /^\s*/.exec(text)?.[0] ?? "";
  const trailing = /\s*$/.exec(text)?.[0] ?? "";
  const core = text.slice(leading.length, text.length - trailing.length);
  if (core.length === 0) {
    return text;
  }

  let rendered = escapeMarkdown(core);
  if (marks.includes("bold")) {
    rendered = `**${rendered}**`;
  }
  if (marks.includes("italic")) {
    rendered = `*${rendered}*`;
  }
  return `${leading}${rendered}${trailing}`;
}

/** Only ASCII slugs keep file names portable across Windows, macOS and Linux. */
export function slugify(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug.length > 0 ? slug : "capitulo";
}
