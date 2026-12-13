export interface RectLike {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly bottom: number;
}

export interface SelectionToolbarPosition {
  readonly top: number;
  readonly left: number;
}

/**
 * Places the floating toolbar just above a selection, relative to its
 * container. Falls back to below the selection when there is no room above.
 */
export function computeSelectionToolbarPosition(
  selectionRect: RectLike,
  containerRect: RectLike,
  toolbarHeight: number,
): SelectionToolbarPosition {
  const gap = 8;
  const aboveTop = selectionRect.top - containerRect.top - toolbarHeight - gap;
  const top =
    aboveTop >= 0 ? aboveTop : selectionRect.bottom - containerRect.top + gap;
  const center =
    selectionRect.left - containerRect.left + selectionRect.width / 2;
  return { top, left: Math.max(0, center) };
}
