import {
  ApplicationError,
  findMissingFictionLinks,
  readPlotLinks,
} from "@shakespeare/domain";
import {
  isFictionNodeKind,
  validateFictionFields,
  type BinderNode,
  type BinderNodeKind,
} from "@shakespeare/shared";

type LinkableNode = Pick<BinderNode, "id" | "kind" | "title" | "metadata">;

/**
 * Fiction fields depend on the node kind, so they are checked where the kind is
 * known. Plot notes must point at characters or locations of the same project.
 * `listProjectNodes` is only called for plot notes.
 */
export function assertFictionMetadata(
  kind: BinderNodeKind,
  metadata: BinderNode["metadata"],
  listProjectNodes: () => readonly LinkableNode[],
): void {
  if (!isFictionNodeKind(kind)) {
    return;
  }
  if (!validateFictionFields(kind, metadata).success) {
    throw new ApplicationError(
      "VALIDATION_ERROR",
      "Los campos de la ficha no son válidos.",
    );
  }
  if (kind !== "plot") {
    return;
  }
  const missing = findMissingFictionLinks(
    readPlotLinks({ metadata }),
    listProjectNodes(),
  );
  if (missing.characterIds.length + missing.locationIds.length > 0) {
    throw new ApplicationError(
      "NOT_FOUND",
      "Una ficha vinculada no existe en el proyecto.",
    );
  }
}
