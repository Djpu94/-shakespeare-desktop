import type { BinderNode } from "@shakespeare/shared";
import { unwrapIpcResult } from "../../lib/ipc-result.js";
import type { BinderApi } from "../binder/binder-types.js";
import {
  buildDocumentMetadata,
  readDocumentMetadataDraft,
  validateDocumentMetadataDraft,
  type DocumentMetadataDraft,
} from "./inspector-metadata.js";

export const MAX_BINDER_TITLE_LENGTH = 200;

export class InvalidDocumentFieldError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidDocumentFieldError";
  }
}

/**
 * Applies a partial metadata change through the same validation and merge
 * rules the Inspector uses. Throws before IPC when the result is invalid.
 */
export async function saveDocumentMetadata(
  api: Pick<BinderApi, "updateBinderNode">,
  node: BinderNode,
  patch: Partial<DocumentMetadataDraft>,
): Promise<BinderNode> {
  const draft: DocumentMetadataDraft = {
    ...readDocumentMetadataDraft(node.metadata),
    ...patch,
  };
  const validationError = validateDocumentMetadataDraft(draft);
  if (validationError !== null) {
    throw new InvalidDocumentFieldError(validationError);
  }

  return unwrapIpcResult(
    await api.updateBinderNode({
      nodeId: node.id,
      metadata: buildDocumentMetadata(node.metadata, draft),
    }),
  );
}

/** Renames a node with the Binder's title rules. */
export async function saveBinderTitle(
  api: Pick<BinderApi, "updateBinderNode">,
  node: BinderNode,
  rawTitle: string,
): Promise<BinderNode> {
  const title = rawTitle.trim();
  if (title === "") {
    throw new InvalidDocumentFieldError("El título es obligatorio.");
  }
  if (title.length > MAX_BINDER_TITLE_LENGTH) {
    throw new InvalidDocumentFieldError(
      `El título no puede superar ${MAX_BINDER_TITLE_LENGTH} caracteres.`,
    );
  }

  return unwrapIpcResult(
    await api.updateBinderNode({ nodeId: node.id, title }),
  );
}
