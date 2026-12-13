import type { CompilationMetadata } from "@shakespeare/shared";
import { escapeHtml, headingHtml, renderBlocksHtml } from "./html.js";
import type { Manuscript } from "./manuscript.js";

const PRINT_STYLESHEET = `@page {
  size: A4;
  margin: 25mm 20mm;
}

body {
  font-family: Georgia, serif;
  font-size: 12pt;
  line-height: 1.5;
  color: #000;
}

.title-page {
  break-after: page;
  padding-top: 35%;
  text-align: center;
}

.book-title {
  font-size: 28pt;
}

.chapter {
  break-before: page;
}

h1, h2, h3, h4, h5, h6 {
  font-family: Arial, sans-serif;
  break-after: avoid;
}

blockquote {
  margin: 1em 2em;
  font-style: italic;
}

pre {
  white-space: pre-wrap;
  font-family: "Courier New", monospace;
}
`;

/**
 * Self-contained HTML for PDF printing. It carries no scripts and is meant to be
 * loaded in a sandboxed window with JavaScript disabled.
 */
export function buildPrintHtml(
  manuscript: Manuscript,
  metadata: CompilationMetadata,
): string {
  const language = escapeHtml(metadata.language);
  const author =
    metadata.author.length > 0
      ? `<p class="author">${escapeHtml(metadata.author)}</p>`
      : "";

  const body = manuscript.entries
    .map((entry) => {
      if (entry.kind === "section") {
        return headingHtml(entry.headingLevel, entry.title);
      }
      return `<section class="chapter">\n${headingHtml(entry.headingLevel, entry.title)}\n${renderBlocksHtml(entry.document.blocks, entry.headingLevel)}\n</section>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="${language}">
<head>
  <meta charset="UTF-8"/>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"/>
  <title>${escapeHtml(metadata.title)}</title>
  <style>${PRINT_STYLESHEET}</style>
</head>
<body>
<header class="title-page">
  <h1 class="book-title">${escapeHtml(metadata.title)}</h1>
  ${author}
</header>
${body}
</body>
</html>
`;
}
