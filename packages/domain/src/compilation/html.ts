import type {
  RichTextBlock,
  RichTextInline,
  RichTextMark,
} from "@shakespeare/shared";
import {
  offsetHeadingLevel,
  type ManuscriptHeadingLevel,
} from "./manuscript.js";

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) => HTML_ESCAPES[character] ?? character,
  );
}

const MARK_TAGS: Readonly<Record<RichTextMark, readonly [string, string]>> = {
  code: ["<code>", "</code>"],
  bold: ["<strong>", "</strong>"],
  italic: ["<em>", "</em>"],
  underline: ["<u>", "</u>"],
};

const MARK_ORDER: readonly RichTextMark[] = [
  "code",
  "bold",
  "italic",
  "underline",
];

export function renderInlineHtml(inlines: readonly RichTextInline[]): string {
  return inlines
    .map((inline) => {
      if (inline.type === "hardBreak") {
        return "<br/>";
      }
      let html = escapeHtml(inline.text);
      for (const mark of MARK_ORDER) {
        if (inline.marks.includes(mark)) {
          const [open, close] = MARK_TAGS[mark];
          html = `${open}${html}${close}`;
        }
      }
      return html;
    })
    .join("");
}

/** Renders rich-text blocks as HTML; inner headings are shifted below the chapter title. */
export function renderBlocksHtml(
  blocks: readonly RichTextBlock[],
  chapterLevel: ManuscriptHeadingLevel,
): string {
  return blocks.map((block) => renderBlockHtml(block, chapterLevel)).join("\n");
}

function renderBlockHtml(
  block: RichTextBlock,
  chapterLevel: ManuscriptHeadingLevel,
): string {
  switch (block.type) {
    case "paragraph":
      return `<p>${renderInlineHtml(block.content)}</p>`;
    case "heading": {
      const level = offsetHeadingLevel(chapterLevel, block.level);
      return `<h${level}>${renderInlineHtml(block.content)}</h${level}>`;
    }
    case "blockquote":
      return `<blockquote><p>${renderInlineHtml(block.content)}</p></blockquote>`;
    case "bulletList":
      return `<ul>${renderListItemsHtml(block.items)}</ul>`;
    case "orderedList":
      return `<ol>${renderListItemsHtml(block.items)}</ol>`;
    case "codeBlock":
      return `<pre><code>${escapeHtml(block.text)}</code></pre>`;
  }
}

function renderListItemsHtml(
  items: readonly (readonly RichTextInline[])[],
): string {
  return items.map((item) => `<li>${renderInlineHtml(item)}</li>`).join("");
}

export function headingHtml(
  level: ManuscriptHeadingLevel,
  title: string,
): string {
  return `<h${level}>${escapeHtml(title)}</h${level}>`;
}
