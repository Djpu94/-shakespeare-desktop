import type { CompilationMetadata } from "@shakespeare/shared";
import { escapeHtml, headingHtml, renderBlocksHtml } from "./html.js";
import type { Manuscript, ManuscriptEntry } from "./manuscript.js";

export interface EpubFile {
  /** Path inside the archive, using forward slashes. */
  readonly path: string;
  readonly content: string;
}

export interface EpubPackageOptions {
  /** Stable publication UUID; the domain never generates identifiers itself. */
  readonly identifier: string;
  /** ISO-8601 UTC timestamp for `dcterms:modified`. */
  readonly modifiedAt: string;
}

export const EPUB_MIMETYPE = "application/epub+zip";

const OPF_PATH = "OEBPS/content.opf";
const NAV_PATH = "OEBPS/nav.xhtml";
const STYLESHEET_PATH = "OEBPS/styles.css";

interface NavNode {
  readonly entry: ManuscriptEntry;
  readonly href: string;
  readonly children: NavNode[];
}

/**
 * EPUB 3 package with a mandatory `mimetype` file first. Callers must store it
 * uncompressed at the start of the archive (see the infra packager).
 */
export function buildEpubFiles(
  manuscript: Manuscript,
  metadata: CompilationMetadata,
  options: EpubPackageOptions,
): EpubFile[] {
  const pages = manuscript.entries.map((entry, index) => ({
    id: pageId(index),
    href: pageHref(index),
    entry,
  }));

  return [
    { path: "mimetype", content: EPUB_MIMETYPE },
    { path: "META-INF/container.xml", content: containerXml() },
    { path: OPF_PATH, content: packageOpf(pages, metadata, options) },
    {
      path: NAV_PATH,
      content: navXhtml(buildNavTree(manuscript.entries), metadata),
    },
    { path: STYLESHEET_PATH, content: STYLESHEET },
    ...pages.map((page) => ({
      path: `OEBPS/${page.href}`,
      content: pageXhtml(page.entry, metadata),
    })),
  ];
}

function pageId(index: number): string {
  return `page-${String(index + 1).padStart(3, "0")}`;
}

function pageHref(index: number): string {
  return `${pageId(index)}.xhtml`;
}

function containerXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="${OPF_PATH}" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;
}

function packageOpf(
  pages: readonly { id: string; href: string }[],
  metadata: CompilationMetadata,
  options: EpubPackageOptions,
): string {
  const creator =
    metadata.author.length > 0
      ? `    <dc:creator>${escapeHtml(metadata.author)}</dc:creator>\n`
      : "";
  const manifest = pages
    .map(
      (page) =>
        `    <item id="${page.id}" href="${page.href}" media-type="application/xhtml+xml"/>`,
    )
    .join("\n");
  const spine = pages
    .map((page) => `    <itemref idref="${page.id}"/>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${escapeHtml(metadata.language)}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">urn:uuid:${escapeHtml(options.identifier)}</dc:identifier>
    <dc:title>${escapeHtml(metadata.title)}</dc:title>
    <dc:language>${escapeHtml(metadata.language)}</dc:language>
${creator}    <meta property="dcterms:modified">${toOpfTimestamp(options.modifiedAt)}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="styles" href="styles.css" media-type="text/css"/>
${manifest}
  </manifest>
  <spine>
${spine}
  </spine>
</package>
`;
}

/** EPUB 3 requires the `CCYY-MM-DDThh:mm:ssZ` form without fractional seconds. */
function toOpfTimestamp(isoTimestamp: string): string {
  return isoTimestamp.replace(/\.\d+Z$/, "Z");
}

/** Builds the nested table of contents from entry depths; sections nest their chapters. */
function buildNavTree(entries: readonly ManuscriptEntry[]): NavNode[] {
  const roots: NavNode[] = [];
  const ancestors: NavNode[] = [];

  entries.forEach((entry, index) => {
    const node: NavNode = { entry, href: pageHref(index), children: [] };
    while (
      ancestors.length > 0 &&
      (ancestors[ancestors.length - 1]?.entry.depth ?? 0) >= entry.depth
    ) {
      ancestors.pop();
    }
    const parent = ancestors[ancestors.length - 1];
    (parent ? parent.children : roots).push(node);
    ancestors.push(node);
  });

  return roots;
}

function navListXhtml(nodes: readonly NavNode[]): string {
  const items = nodes
    .map((node) => {
      const nested =
        node.children.length > 0 ? navListXhtml(node.children) : "";
      return `<li><a href="${node.href}">${escapeHtml(node.entry.title)}</a>${nested}</li>`;
    })
    .join("");
  return `<ol>${items}</ol>`;
}

function navXhtml(
  tree: readonly NavNode[],
  metadata: CompilationMetadata,
): string {
  const label = metadata.language.toLowerCase().startsWith("es")
    ? "Índice"
    : "Contents";
  return documentXhtml(
    metadata,
    label,
    `<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc" id="toc">
<h1>${escapeHtml(label)}</h1>
${navListXhtml(tree)}
</nav>`,
  );
}

function pageXhtml(
  entry: ManuscriptEntry,
  metadata: CompilationMetadata,
): string {
  const heading = headingHtml(entry.headingLevel, entry.title);
  const body =
    entry.kind === "chapter"
      ? `${heading}\n${renderBlocksHtml(entry.document.blocks, entry.headingLevel)}`
      : heading;
  return documentXhtml(metadata, entry.title, body);
}

function documentXhtml(
  metadata: CompilationMetadata,
  title: string,
  body: string,
): string {
  const language = escapeHtml(metadata.language);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${language}" lang="${language}">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
${body}
</body>
</html>
`;
}

const STYLESHEET = `body {
  font-family: serif;
  line-height: 1.5;
  margin: 5%;
}

h1, h2, h3, h4, h5, h6 {
  font-family: sans-serif;
  line-height: 1.2;
}

blockquote {
  margin: 1em 2em;
  font-style: italic;
}

pre {
  white-space: pre-wrap;
  font-family: monospace;
}
`;
