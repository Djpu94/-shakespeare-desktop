import type { BinderNode } from "@shakespeare/shared";
import { unwrapIpcResult } from "../../lib/ipc-result.js";
import { applyBinderMove, isValidBinderMove } from "./binder-tree.js";
import type { BinderApi } from "./binder-types.js";

export interface BinderMoveRequest {
  nodeId: string;
  parentId: string | null;
  position: number;
}

export interface BinderMoveResult {
  moved: BinderNode;
  nodes: BinderNode[];
}

export class InvalidBinderMoveError extends Error {
  constructor() {
    super(
      "Ese movimiento no es válido: solo las carpetas pueden contener elementos y una carpeta no puede moverse dentro de sí misma.",
    );
    this.name = "InvalidBinderMoveError";
  }
}

/**
 * The only move operation for the binder tree, shared by the Binder and the
 * Corkboard. It validates against the current list, persists through IPC, and
 * returns the list rebuilt from the confirmed node so both views stay in sync.
 */
export async function moveBinderNodeInList(
  api: Pick<BinderApi, "moveBinderNode">,
  nodes: readonly BinderNode[],
  request: BinderMoveRequest,
): Promise<BinderMoveResult> {
  if (
    !isValidBinderMove(
      nodes,
      request.nodeId,
      request.parentId,
      request.position,
    )
  ) {
    throw new InvalidBinderMoveError();
  }

  const moved = unwrapIpcResult(await api.moveBinderNode(request));
  return { moved, nodes: applyBinderMove(nodes, moved) };
}
