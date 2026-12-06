import {
  countRichTextWords,
  parseRichTextContent,
  type BinderNode,
} from "@shakespeare/shared";
import {
  buildBinderTree,
  compareBinderNodes,
  flattenBinderTree,
  type BinderTreeNode,
} from "../binder/binder-tree.js";
import {
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_LABEL_COLOR_LABELS,
  readDocumentMetadataDraft,
  type DocumentMetadataDraft,
} from "../inspector/inspector-metadata.js";

export type OutlinerColumnId =
  "title" | "synopsis" | "status" | "label" | "wordCount";

export type OutlinerSortDirection = "asc" | "desc";

export interface OutlinerSort {
  readonly column: OutlinerColumnId;
  readonly direction: OutlinerSortDirection;
}

export interface OutlinerRow {
  readonly node: BinderNode;
  readonly level: number;
  readonly siblingIndex: number;
  readonly siblingCount: number;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
  readonly metadata: DocumentMetadataDraft;
  readonly wordCount: number;
}

export const OUTLINER_COLUMN_IDS: readonly OutlinerColumnId[] = [
  "title",
  "synopsis",
  "status",
  "label",
  "wordCount",
];

export const OUTLINER_COLUMN_DEFAULT_WIDTHS: Record<OutlinerColumnId, number> =
  {
    title: 260,
    synopsis: 320,
    status: 130,
    label: 130,
    wordCount: 96,
  };

export const OUTLINER_COLUMN_MIN_WIDTH = 72;
export const OUTLINER_COLUMN_MAX_WIDTH = 720;

export type OutlinerColumnWidths = Record<OutlinerColumnId, number>;

const collator = new Intl.Collator("es", { sensitivity: "base" });

function countNodeWords(node: BinderNode): number {
  if (node.kind === "folder" || node.content === null) {
    return 0;
  }
  return countRichTextWords(parseRichTextContent(node.content));
}

function compareByColumn(
  first: OutlinerRow,
  second: OutlinerRow,
  column: OutlinerColumnId,
): number {
  switch (column) {
    case "title":
      return collator.compare(first.node.title, second.node.title);
    case "synopsis":
      return collator.compare(
        first.metadata.synopsis,
        second.metadata.synopsis,
      );
    case "status":
      return collator.compare(
        DOCUMENT_STATUS_LABELS[first.metadata.status],
        DOCUMENT_STATUS_LABELS[second.metadata.status],
      );
    case "label":
      return collator.compare(
        first.metadata.labelColor === null
          ? ""
          : DOCUMENT_LABEL_COLOR_LABELS[first.metadata.labelColor],
        second.metadata.labelColor === null
          ? ""
          : DOCUMENT_LABEL_COLOR_LABELS[second.metadata.labelColor],
      );
    case "wordCount":
      return first.wordCount - second.wordCount;
  }
}

/**
 * Sorts only within each sibling group so hierarchy is preserved and a
 * folder's children stay under it. Ties fall back to the persisted order.
 */
function sortTreeSiblings(
  entries: readonly BinderTreeNode[],
  rowsById: ReadonlyMap<string, OutlinerRow>,
  sort: OutlinerSort,
): BinderTreeNode[] {
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...entries]
    .sort((first, second) => {
      const firstRow = rowsById.get(first.node.id);
      const secondRow = rowsById.get(second.node.id);
      const byColumn =
        firstRow !== undefined && secondRow !== undefined
          ? compareByColumn(firstRow, secondRow, sort.column)
          : 0;
      return sign * byColumn || compareBinderNodes(first.node, second.node);
    })
    .map((entry) => ({
      node: entry.node,
      children: sortTreeSiblings(entry.children, rowsById, sort),
    }));
}

/**
 * Builds the visible Outliner rows from the shared binder nodes. Expansion and
 * sorting are view state only; persisted order changes only through moves.
 */
export function buildOutlinerRows(
  nodes: readonly BinderNode[],
  expandedNodeIds: ReadonlySet<string>,
  sort: OutlinerSort | null = null,
): OutlinerRow[] {
  const tree = buildBinderTree(nodes);
  const childCounts = new Map<string, number>();
  for (const node of nodes) {
    if (node.parentId !== null) {
      childCounts.set(node.parentId, (childCounts.get(node.parentId) ?? 0) + 1);
    }
  }

  const baseRows = new Map<string, OutlinerRow>();
  for (const entry of flattenBinderTree(tree, expandedNodeIds)) {
    baseRows.set(entry.node.id, {
      node: entry.node,
      level: entry.level,
      siblingIndex: entry.siblingIndex,
      siblingCount: entry.siblingCount,
      hasChildren: (childCounts.get(entry.node.id) ?? 0) > 0,
      expanded: expandedNodeIds.has(entry.node.id),
      metadata: readDocumentMetadataDraft(entry.node.metadata),
      wordCount: countNodeWords(entry.node),
    });
  }

  if (sort === null) {
    return flattenBinderTree(tree, expandedNodeIds).map(
      (entry) => baseRows.get(entry.node.id) as OutlinerRow,
    );
  }

  const sortedTree = sortTreeSiblings(tree, baseRows, sort);
  return flattenBinderTree(sortedTree, expandedNodeIds).map(
    (entry) => baseRows.get(entry.node.id) as OutlinerRow,
  );
}

export function clampColumnWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return OUTLINER_COLUMN_MIN_WIDTH;
  }
  return Math.min(
    OUTLINER_COLUMN_MAX_WIDTH,
    Math.max(OUTLINER_COLUMN_MIN_WIDTH, Math.round(width)),
  );
}

export function defaultColumnWidths(): OutlinerColumnWidths {
  return { ...OUTLINER_COLUMN_DEFAULT_WIDTHS };
}

const STORAGE_PREFIX = "shakespeare.outliner.columns.";

/**
 * Persists column widths per project. These are view preferences, so they
 * never touch the shared binder data.
 */
export class OutlinerColumnWidthStore {
  constructor(private readonly storage: Pick<Storage, "getItem" | "setItem">) {}

  read(projectId: string): OutlinerColumnWidths {
    const widths = defaultColumnWidths();
    const raw = this.storage.getItem(STORAGE_PREFIX + projectId);
    if (raw === null) {
      return widths;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return widths;
    }
    if (typeof parsed !== "object" || parsed === null) {
      return widths;
    }

    for (const column of OUTLINER_COLUMN_IDS) {
      const value = (parsed as Record<string, unknown>)[column];
      if (typeof value === "number") {
        widths[column] = clampColumnWidth(value);
      }
    }
    return widths;
  }

  write(projectId: string, widths: OutlinerColumnWidths): void {
    const clamped = defaultColumnWidths();
    for (const column of OUTLINER_COLUMN_IDS) {
      clamped[column] = clampColumnWidth(widths[column]);
    }
    this.storage.setItem(STORAGE_PREFIX + projectId, JSON.stringify(clamped));
  }
}
