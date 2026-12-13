import {
  countRichTextWords,
  createEmptyRichTextDocument,
  isEmptyRichTextDocument,
  parseRichTextContent,
  RichTextContentError,
  type BinderNode,
  type CompilationPreview,
  type CompilationPreviewEntry,
  type RichTextDocument,
} from "@shakespeare/shared";
import { ApplicationError } from "../application-error.js";

export type ManuscriptHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface ManuscriptSection {
  readonly kind: "section";
  readonly nodeId: string;
  readonly title: string;
  readonly depth: number;
  readonly headingLevel: ManuscriptHeadingLevel;
}

export interface ManuscriptChapter {
  readonly kind: "chapter";
  readonly nodeId: string;
  readonly title: string;
  readonly depth: number;
  readonly headingLevel: ManuscriptHeadingLevel;
  readonly document: RichTextDocument;
  readonly wordCount: number;
}

export type ManuscriptEntry = ManuscriptSection | ManuscriptChapter;

/** Ordered, depth-first snapshot of the manuscript. Empty chapters are never included. */
export interface Manuscript {
  readonly entries: readonly ManuscriptEntry[];
  readonly chapterCount: number;
  readonly wordCount: number;
}

export interface BuildManuscriptInput {
  /** Every node of the project; the builder filters the manuscript subset itself. */
  readonly nodes: readonly BinderNode[];
  /** Omitted selects the whole manuscript; an explicit list selects subtrees. */
  readonly nodeIds?: readonly string[];
}

const MANUSCRIPT_KINDS: ReadonlySet<BinderNode["kind"]> = new Set([
  "folder",
  "scene",
  "document",
]);

/** Maps a rich-text heading (1–3) inside a chapter so it always sits below the chapter title. */
export function offsetHeadingLevel(
  chapterLevel: ManuscriptHeadingLevel,
  richTextLevel: number,
): ManuscriptHeadingLevel {
  return Math.min(6, chapterLevel + richTextLevel) as ManuscriptHeadingLevel;
}

export function buildManuscript(input: BuildManuscriptInput): Manuscript {
  const nodesById = new Map(input.nodes.map((node) => [node.id, node]));
  const selected = input.nodeIds === undefined ? null : new Set(input.nodeIds);

  if (selected) {
    for (const nodeId of selected) {
      if (!nodesById.has(nodeId)) {
        throw new ApplicationError(
          "NOT_FOUND",
          "Uno de los nodos seleccionados no existe en el proyecto.",
        );
      }
    }
  }

  const childrenByParent = new Map<string | null, BinderNode[]>();
  for (const node of input.nodes) {
    const siblings = childrenByParent.get(node.parentId) ?? [];
    siblings.push(node);
    childrenByParent.set(node.parentId, siblings);
  }
  for (const siblings of childrenByParent.values()) {
    siblings.sort((left, right) => left.position - right.position);
  }

  const collected = collectLevel(childrenByParent.get(null) ?? [], 0, false, {
    selected,
    childrenOf: (parentId) => childrenByParent.get(parentId) ?? [],
  });

  if (collected.entries.length === 0) {
    throw new ApplicationError(
      "INVALID_OPERATION",
      "No hay contenido para compilar en la selección.",
    );
  }

  return {
    entries: collected.entries,
    chapterCount: collected.entries.filter((entry) => entry.kind === "chapter")
      .length,
    wordCount: collected.wordCount,
  };
}

export function toCompilationPreview(
  manuscript: Manuscript,
  projectTitle: string,
): CompilationPreview {
  const entries: CompilationPreviewEntry[] = manuscript.entries.map(
    (entry) => ({
      nodeId: entry.nodeId,
      kind: entry.kind,
      title: entry.title,
      depth: entry.depth,
      headingLevel: entry.headingLevel,
      wordCount: entry.kind === "chapter" ? entry.wordCount : 0,
    }),
  );

  return {
    title: projectTitle,
    chapterCount: manuscript.chapterCount,
    wordCount: manuscript.wordCount,
    entries,
  };
}

interface CollectContext {
  readonly selected: ReadonlySet<string> | null;
  readonly childrenOf: (parentId: string) => readonly BinderNode[];
}

interface CollectedLevel {
  readonly entries: ManuscriptEntry[];
  readonly wordCount: number;
}

function collectLevel(
  siblings: readonly BinderNode[],
  depth: number,
  inheritedSelection: boolean,
  context: CollectContext,
): CollectedLevel {
  const entries: ManuscriptEntry[] = [];
  let wordCount = 0;

  for (const node of siblings) {
    if (!MANUSCRIPT_KINDS.has(node.kind)) {
      continue;
    }

    const isSelected =
      context.selected === null ||
      inheritedSelection ||
      context.selected.has(node.id);

    if (node.kind === "folder") {
      const children = collectLevel(
        context.childrenOf(node.id),
        depth + 1,
        isSelected,
        context,
      );
      if (children.entries.length > 0) {
        entries.push(
          {
            kind: "section",
            nodeId: node.id,
            title: node.title,
            depth,
            headingLevel: headingLevelForDepth(depth),
          },
          ...children.entries,
        );
        wordCount += children.wordCount;
      }
      continue;
    }

    if (!isSelected) {
      continue;
    }

    const document = readChapterDocument(node);
    if (isEmptyRichTextDocument(document)) {
      continue;
    }

    const chapterWords = countRichTextWords(document);
    entries.push({
      kind: "chapter",
      nodeId: node.id,
      title: node.title,
      depth,
      headingLevel: headingLevelForDepth(depth),
      document,
      wordCount: chapterWords,
    });
    wordCount += chapterWords;
  }

  return { entries, wordCount };
}

function readChapterDocument(node: BinderNode): RichTextDocument {
  if (node.content === null) {
    return createEmptyRichTextDocument();
  }

  try {
    return parseRichTextContent(node.content);
  } catch (error) {
    if (error instanceof RichTextContentError) {
      throw new ApplicationError(
        "INVALID_OPERATION",
        `El contenido de «${node.title}» está dañado y no puede compilarse.`,
      );
    }
    throw error;
  }
}

function headingLevelForDepth(depth: number): ManuscriptHeadingLevel {
  return Math.min(6, depth + 1) as ManuscriptHeadingLevel;
}
