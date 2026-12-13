export const FOCUS_PARAGRAPH_ATTRIBUTE = "data-focus-current";

/**
 * Marks the top-level block that holds the caret so the stylesheet can dim the
 * rest of the manuscript. Marks are presentation-only: the content reader works
 * from tags and nodes, so the attribute never reaches the stored document.
 */
export function markCurrentParagraph(
  root: HTMLElement,
  enabled: boolean,
): void {
  for (const marked of root.querySelectorAll(
    `[${FOCUS_PARAGRAPH_ATTRIBUTE}]`,
  )) {
    marked.removeAttribute(FOCUS_PARAGRAPH_ATTRIBUTE);
  }
  if (!enabled) {
    return;
  }

  const selection = root.ownerDocument.getSelection();
  const anchor = selection?.anchorNode ?? null;
  if (anchor === null || !root.contains(anchor)) {
    return;
  }

  const block = Array.from(root.children).find((child) =>
    child.contains(anchor),
  );
  block?.setAttribute(FOCUS_PARAGRAPH_ATTRIBUTE, "");
}
