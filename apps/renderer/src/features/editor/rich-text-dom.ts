import type { RichTextDocument } from "@shakespeare/shared";
import {
  buildRichTextRenderPlan,
  type RichTextRenderNode,
} from "./rich-text-render.js";

export type EditorBlockType =
  | "paragraph"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bulletList"
  | "orderedList"
  | "blockquote"
  | "codeBlock";

export interface EditorFormattingState {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly inlineCode: boolean;
  readonly blockType: EditorBlockType;
}

export const EMPTY_FORMATTING_STATE: EditorFormattingState = {
  bold: false,
  italic: false,
  underline: false,
  inlineCode: false,
  blockType: "paragraph",
};

function appendRenderNodes(
  parent: Node,
  nodes: readonly RichTextRenderNode[],
  ownerDocument: Document,
): void {
  for (const node of nodes) {
    if (node.type === "text") {
      parent.appendChild(ownerDocument.createTextNode(node.text));
      continue;
    }
    const element = ownerDocument.createElement(node.tag);
    if (node.tag !== "br") {
      appendRenderNodes(element, node.children, ownerDocument);
    }
    parent.appendChild(element);
  }
}

export function renderRichTextDocument(
  document: RichTextDocument,
  ownerDocument: Document = globalThis.document,
): DocumentFragment {
  const fragment = ownerDocument.createDocumentFragment();
  for (const block of buildRichTextRenderPlan(document)) {
    const element = ownerDocument.createElement(block.tag);
    element.setAttribute("data-block-index", String(block.blockIndex));
    if (block.type === "list") {
      for (const item of block.items) {
        const listItem = ownerDocument.createElement("li");
        listItem.setAttribute("data-block-index", String(block.blockIndex));
        listItem.setAttribute("data-item-index", String(item.itemIndex));
        appendRenderNodes(listItem, item.children, ownerDocument);
        element.appendChild(listItem);
      }
    } else {
      appendRenderNodes(element, block.children, ownerDocument);
    }
    fragment.appendChild(element);
  }
  return fragment;
}

export function areFormattingStatesEqual(
  first: EditorFormattingState,
  second: EditorFormattingState,
): boolean {
  return (
    first.bold === second.bold &&
    first.italic === second.italic &&
    first.underline === second.underline &&
    first.inlineCode === second.inlineCode &&
    first.blockType === second.blockType
  );
}
