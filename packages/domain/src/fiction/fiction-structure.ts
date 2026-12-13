import type { BinderNode, BinderNodeKind } from "@shakespeare/shared";

export const FICTION_ENTRY_KINDS = [
  "character",
  "location",
  "plot",
] as const satisfies readonly BinderNodeKind[];

export type FictionEntryKind = (typeof FICTION_ENTRY_KINDS)[number];

export type FictionNode = Pick<
  BinderNode,
  "id" | "parentId" | "kind" | "title" | "position"
>;

export interface NarrativeOutlineItem {
  id: string;
  title: string;
  kind: BinderNodeKind;
  depth: number;
}

const MANUSCRIPT_OUTLINE_KINDS: readonly BinderNodeKind[] = [
  "folder",
  "scene",
  "document",
];

function compareByTitle(left: FictionNode, right: FictionNode): number {
  return left.title.localeCompare(right.title, "es", { sensitivity: "base" });
}

/** Fichas of one kind (character, location, or plot note), ordered by title. */
export function listFictionEntries<T extends FictionNode>(
  nodes: readonly T[],
  kind: FictionEntryKind,
): T[] {
  return nodes.filter((node) => node.kind === kind).sort(compareByTitle);
}

/**
 * Depth-first outline of the manuscript tree (acts/chapters as folders, scenes
 * and documents as leaves). It reads the binder itself, so there is no second
 * source of truth. Research kinds are excluded.
 */
export function buildNarrativeOutline<T extends FictionNode>(
  nodes: readonly T[],
): NarrativeOutlineItem[] {
  const items: NarrativeOutlineItem[] = [];

  const visit = (parentId: string | null, depth: number): void => {
    nodes
      .filter(
        (node) =>
          node.parentId === parentId &&
          MANUSCRIPT_OUTLINE_KINDS.includes(node.kind),
      )
      .sort((left, right) => left.position - right.position)
      .forEach((node) => {
        items.push({
          id: node.id,
          title: node.title,
          kind: node.kind,
          depth,
        });
        visit(node.id, depth + 1);
      });
  };

  visit(null, 0);
  return items;
}
