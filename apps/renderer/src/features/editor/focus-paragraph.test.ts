// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  FOCUS_PARAGRAPH_ATTRIBUTE,
  markCurrentParagraph,
} from "./focus-paragraph.js";

function setup(): HTMLDivElement {
  const root = document.createElement("div");
  root.contentEditable = "true";
  root.innerHTML =
    "<p>Primero</p><p>Segundo <em>enfatizado</em></p><p>Tercero</p>";
  document.body.append(root);
  return root;
}

function placeCaret(node: Node, offset: number): void {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

describe("markCurrentParagraph", () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.getSelection()?.removeAllRanges();
  });

  it("marks the block containing the caret, even inside nested inline nodes", () => {
    const root = setup();
    const emphasis = root.querySelector("em")?.firstChild;
    if (!emphasis) throw new Error("fixture missing");
    placeCaret(emphasis, 2);

    markCurrentParagraph(root, true);

    const marked = root.querySelectorAll(`[${FOCUS_PARAGRAPH_ATTRIBUTE}]`);
    expect(marked).toHaveLength(1);
    expect(marked[0]?.textContent).toBe("Segundo enfatizado");
  });

  it("moves the mark when the caret moves and clears it when disabled", () => {
    const root = setup();
    const first = root.querySelector("p")?.firstChild;
    if (!first) throw new Error("fixture missing");
    placeCaret(first, 1);
    markCurrentParagraph(root, true);
    markCurrentParagraph(root, true);
    expect(
      root.querySelectorAll(`[${FOCUS_PARAGRAPH_ATTRIBUTE}]`),
    ).toHaveLength(1);

    markCurrentParagraph(root, false);
    expect(
      root.querySelectorAll(`[${FOCUS_PARAGRAPH_ATTRIBUTE}]`),
    ).toHaveLength(0);
  });

  it("does not mark anything when the selection is outside the editor", () => {
    const root = setup();
    const outside = document.createElement("span");
    outside.textContent = "fuera";
    document.body.append(outside);
    placeCaret(outside.firstChild ?? outside, 0);

    markCurrentParagraph(root, true);

    expect(root.querySelector(`[${FOCUS_PARAGRAPH_ATTRIBUTE}]`)).toBeNull();
  });
});
