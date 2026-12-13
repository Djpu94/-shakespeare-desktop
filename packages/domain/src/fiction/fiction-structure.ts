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

function compareByTitle(
  left: Pick<FictionNode, "title">,
  right: Pick<FictionNode, "title">,
): number {
  return left.title.localeCompare(right.title, "es", { sensitivity: "base" });
}

/** Fichas of one kind (character, location, or plot note), ordered by title. */
export function listFictionEntries<T extends FictionNode>(
  nodes: readonly T[],
  kind: FictionEntryKind,
): T[] {
  return nodes.filter((node) => node.kind === kind).sort(compareByTitle);
}

export type FictionLinkNode = Pick<
  BinderNode,
  "id" | "kind" | "title" | "metadata"
>;

export interface FictionLinks {
  characterIds: string[];
  locationIds: string[];
}

function readIdList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/** Character and location ids a plot note points to. Missing or malformed lists read as empty. */
export function readPlotLinks(
  node: Pick<FictionLinkNode, "metadata">,
): FictionLinks {
  return {
    characterIds: readIdList(node.metadata.characterIds),
    locationIds: readIdList(node.metadata.locationIds),
  };
}

/** Plot notes where the given character appears. */
export function listPlotsLinkingCharacter<T extends FictionLinkNode>(
  nodes: readonly T[],
  characterId: string,
): T[] {
  return nodes.filter(
    (node) =>
      node.kind === "plot" &&
      readPlotLinks(node).characterIds.includes(characterId),
  );
}

/** Plot notes that take place at the given location. */
export function listPlotsLinkingLocation<T extends FictionLinkNode>(
  nodes: readonly T[],
  locationId: string,
): T[] {
  return nodes.filter(
    (node) =>
      node.kind === "plot" &&
      readPlotLinks(node).locationIds.includes(locationId),
  );
}

/** Characters that appear in at least one plot note linked to the location, ordered by title. */
export function listCharactersAtLocation<T extends FictionLinkNode>(
  nodes: readonly T[],
  locationId: string,
): T[] {
  const characterIds = new Set(
    listPlotsLinkingLocation(nodes, locationId).flatMap(
      (plot) => readPlotLinks(plot).characterIds,
    ),
  );
  return nodes
    .filter((node) => node.kind === "character" && characterIds.has(node.id))
    .sort(compareByTitle);
}

/**
 * Ids referenced by a plot note that do not exist as a character or location
 * in the given project nodes.
 */
export function findMissingFictionLinks(
  links: FictionLinks,
  nodes: readonly FictionLinkNode[],
): FictionLinks {
  const byId = new Map(nodes.map((node) => [node.id, node.kind]));
  return {
    characterIds: links.characterIds.filter(
      (id) => byId.get(id) !== "character",
    ),
    locationIds: links.locationIds.filter((id) => byId.get(id) !== "location"),
  };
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
