import type { BinderNode } from "@shakespeare/shared";

export interface BinderTreeRow {
  readonly node: BinderNode;
  readonly depth: number;
}

/** Depth-first rows in binder order (siblings sorted by position). */
export function flattenBinderTree(
  nodes: readonly BinderNode[],
): BinderTreeRow[] {
  const childrenByParent = new Map<string | null, BinderNode[]>();
  for (const node of nodes) {
    const siblings = childrenByParent.get(node.parentId) ?? [];
    siblings.push(node);
    childrenByParent.set(node.parentId, siblings);
  }
  for (const siblings of childrenByParent.values()) {
    siblings.sort((left, right) => left.position - right.position);
  }

  const rows: BinderTreeRow[] = [];
  const visit = (parentId: string | null, depth: number) => {
    for (const node of childrenByParent.get(parentId) ?? []) {
      rows.push({ node, depth });
      visit(node.id, depth + 1);
    }
  };
  visit(null, 0);
  return rows;
}

export function selectAllNodeIds(nodes: readonly BinderNode[]): Set<string> {
  return new Set(nodes.map((node) => node.id));
}

/** Checking or unchecking a node also applies the same state to all of its descendants. */
export function toggleNodeWithDescendants(
  nodes: readonly BinderNode[],
  selected: ReadonlySet<string>,
  nodeId: string,
): Set<string> {
  const next = new Set(selected);
  const shouldSelect = !selected.has(nodeId);
  const pending = [nodeId];

  while (pending.length > 0) {
    const currentId = pending.pop()!;
    if (shouldSelect) {
      next.add(currentId);
    } else {
      next.delete(currentId);
    }
    for (const child of nodes) {
      if (child.parentId === currentId) {
        pending.push(child.id);
      }
    }
  }

  return next;
}
