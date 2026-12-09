import type { BinderNode, CreateBinderNodeInput } from "@shakespeare/shared";
import type { FictionEntryKind } from "@shakespeare/domain";

export const MAX_ENTRY_TITLE_LENGTH = 200;

/** Returns a Spanish user-facing message, or null when the title is usable. */
export function validateEntryTitle(title: string): string | null {
  const trimmed = title.trim();
  if (trimmed.length === 0) {
    return "El nombre no puede estar vacío.";
  }
  if (trimmed.length > MAX_ENTRY_TITLE_LENGTH) {
    return `El nombre no puede superar ${MAX_ENTRY_TITLE_LENGTH} caracteres.`;
  }
  return null;
}

/** Fichas live at the binder root, next to the manuscript, with empty content like other documents. */
export function buildEntryCreateInput(input: {
  projectId: string;
  kind: FictionEntryKind;
  title: string;
}): CreateBinderNodeInput {
  return {
    projectId: input.projectId,
    parentId: null,
    kind: input.kind,
    title: input.title.trim(),
    content: "",
    metadata: {},
  };
}

export function replaceNode(
  nodes: readonly BinderNode[],
  updated: BinderNode,
): BinderNode[] {
  return nodes.map((node) => (node.id === updated.id ? updated : node));
}

/**
 * Removes a node and its descendants, then closes the position gap among its
 * former siblings so positions stay contiguous from zero.
 */
export function removeNodeSubtree(
  nodes: readonly BinderNode[],
  removed: BinderNode,
): BinderNode[] {
  const removedIds = new Set<string>([removed.id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of nodes) {
      if (
        node.parentId !== null &&
        removedIds.has(node.parentId) &&
        !removedIds.has(node.id)
      ) {
        removedIds.add(node.id);
        grew = true;
      }
    }
  }

  return nodes
    .filter((node) => !removedIds.has(node.id))
    .map((node) =>
      node.parentId === removed.parentId && node.position > removed.position
        ? { ...node, position: node.position - 1 }
        : node,
    );
}
