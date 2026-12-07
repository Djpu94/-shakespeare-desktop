import { $createCodeNode, $isCodeNode } from "@lexical/code";
import {
  $createListItemNode,
  $createListNode,
  $insertList,
  $isListItemNode,
  $isListNode,
  $removeList,
} from "@lexical/list";
import { $setBlocksType } from "@lexical/selection";
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
  $isQuoteNode,
  type HeadingTagType,
} from "@lexical/rich-text";
import {
  $createLineBreakNode,
  $createParagraphNode,
  $createTextNode,
  $findMatchingParent,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isLineBreakNode,
  $isRangeSelection,
  $isTextNode,
  IS_BOLD,
  IS_CODE,
  IS_ITALIC,
  IS_UNDERLINE,
  type ElementNode,
  type LexicalNode,
  type RangeSelection,
} from "lexical";
import type {
  RichTextBlock,
  RichTextDocument,
  RichTextHeadingLevel,
  RichTextInline,
  RichTextMark,
} from "@shakespeare/shared";
import {
  RICH_TEXT_DOCUMENT_VERSION,
  RICH_TEXT_MARKS,
  RichTextContentError,
} from "@shakespeare/shared";
import type { EditorCommand } from "./editor-commands.js";
import type { EditorCursor } from "./cursor-position.js";
import {
  EMPTY_FORMATTING_STATE,
  type EditorBlockType,
  type EditorFormattingState,
} from "./rich-text-dom.js";

const MARK_FORMATS: Record<RichTextMark, number> = {
  bold: IS_BOLD,
  italic: IS_ITALIC,
  underline: IS_UNDERLINE,
  code: IS_CODE,
};

const HEADING_TAGS = {
  1: "h1",
  2: "h2",
  3: "h3",
} as const satisfies Record<RichTextHeadingLevel, HeadingTagType>;

function unsupportedNode(node: LexicalNode): RichTextContentError {
  return new RichTextContentError(
    "INVALID_CONTENT",
    `Nodo no soportado por el editor: ${node.getType()}`,
  );
}

function inlineLength(node: LexicalNode): number {
  return $isLineBreakNode(node) ? 1 : node.getTextContent().length;
}

function readInlines(container: ElementNode): RichTextInline[] {
  const inlines: RichTextInline[] = [];
  for (const child of container.getChildren()) {
    if ($isLineBreakNode(child)) {
      inlines.push({ type: "hardBreak" });
    } else if ($isTextNode(child)) {
      const text = child.getTextContent();
      if (text.length > 0) {
        inlines.push({
          type: "text",
          text,
          marks: RICH_TEXT_MARKS.filter((mark) => child.hasFormat(mark)),
        });
      }
    } else {
      throw unsupportedNode(child);
    }
  }
  return inlines;
}

function readBlock(node: LexicalNode): unknown {
  if ($isHeadingNode(node)) {
    return {
      type: "heading",
      level: Number(node.getTag().slice(1)),
      content: readInlines(node),
    };
  }
  if ($isQuoteNode(node)) {
    return { type: "blockquote", content: readInlines(node) };
  }
  if ($isCodeNode(node)) {
    return { type: "codeBlock", text: node.getTextContent() };
  }
  if ($isListNode(node)) {
    const items = node.getChildren().map((item) => {
      if (!$isListItemNode(item)) {
        throw unsupportedNode(item);
      }
      return readInlines(item);
    });
    return {
      type: node.getListType() === "number" ? "orderedList" : "bulletList",
      items,
    };
  }
  if ($isElementNode(node) && node.getType() === "paragraph") {
    return { type: "paragraph", content: readInlines(node) };
  }
  throw unsupportedNode(node);
}

/**
 * Reads the Lexical tree into the persisted document shape. The result is
 * unvalidated: callers must parse it with RichTextDocumentSchema before it
 * leaves the editor.
 */
export function $readRichTextDraft(): unknown {
  return {
    version: RICH_TEXT_DOCUMENT_VERSION,
    blocks: $getRoot().getChildren().map(readBlock),
  };
}

function appendInlines(
  container: ElementNode,
  inlines: readonly RichTextInline[],
): void {
  for (const inline of inlines) {
    if (inline.type === "hardBreak") {
      container.append($createLineBreakNode());
      continue;
    }
    const node = $createTextNode(inline.text);
    node.setFormat(
      inline.marks.reduce((format, mark) => format | MARK_FORMATS[mark], 0),
    );
    container.append(node);
  }
}

function createBlockNode(block: RichTextBlock): ElementNode {
  switch (block.type) {
    case "paragraph": {
      const node = $createParagraphNode();
      appendInlines(node, block.content);
      return node;
    }
    case "heading": {
      const node = $createHeadingNode(HEADING_TAGS[block.level]);
      appendInlines(node, block.content);
      return node;
    }
    case "blockquote": {
      const node = $createQuoteNode();
      appendInlines(node, block.content);
      return node;
    }
    case "bulletList":
    case "orderedList": {
      const list = $createListNode(
        block.type === "orderedList" ? "number" : "bullet",
      );
      for (const item of block.items) {
        const listItem = $createListItemNode();
        appendInlines(listItem, item);
        list.append(listItem);
      }
      return list;
    }
    case "codeBlock": {
      const node = $createCodeNode();
      block.text.split("\n").forEach((line, index) => {
        if (index > 0) {
          node.append($createLineBreakNode());
        }
        if (line.length > 0) {
          node.append($createTextNode(line));
        }
      });
      return node;
    }
  }
}

/** Replaces the editor content with the given persisted document. */
export function $writeRichTextDocument(document: RichTextDocument): void {
  const root = $getRoot();
  root.clear();
  for (const block of document.blocks) {
    root.append(createBlockNode(block));
  }
}

function $offsetWithin(
  container: ElementNode,
  anchorNode: LexicalNode,
  anchorOffset: number,
): number {
  const children = container.getChildren();
  if (anchorNode.is(container)) {
    return children
      .slice(0, anchorOffset)
      .reduce((total, child) => total + inlineLength(child), 0);
  }

  let total = 0;
  for (const child of children) {
    if (child.is(anchorNode)) {
      return total + anchorOffset;
    }
    total += inlineLength(child);
  }
  return total;
}

function $currentBlock(selection: RangeSelection): ElementNode | null {
  return selection.anchor.getNode().getTopLevelElement();
}

/** Returns the caret as a DOM-free position, or null when there is no selection. */
export function $readEditorCursor(): EditorCursor | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) {
    return null;
  }

  const anchorNode = selection.anchor.getNode();
  const block = anchorNode.getTopLevelElement();
  if (block === null) {
    return null;
  }

  const blockIndex = block.getIndexWithinParent();
  if ($isListNode(block)) {
    const item = $findMatchingParent(anchorNode, $isListItemNode);
    if (item === null) {
      return null;
    }
    return {
      blockIndex,
      itemIndex: item.getIndexWithinParent(),
      offset: $offsetWithin(item, anchorNode, selection.anchor.offset),
    };
  }

  return {
    blockIndex,
    itemIndex: null,
    offset: $offsetWithin(block, anchorNode, selection.anchor.offset),
  };
}

function $selectOffset(container: ElementNode, offset: number): void {
  let remaining = offset;
  for (const child of container.getChildren()) {
    const length = inlineLength(child);
    if (remaining <= length) {
      if ($isTextNode(child)) {
        child.select(remaining, remaining);
      } else {
        const index = child.getIndexWithinParent();
        const point = remaining === 0 ? index : index + 1;
        container.select(point, point);
      }
      return;
    }
    remaining -= length;
  }
  container.selectEnd();
}

/** Places the caret at a position previously read by $readEditorCursor. */
export function $restoreEditorCursor(cursor: EditorCursor): void {
  const root = $getRoot();
  const block = root.getChildren()[cursor.blockIndex];
  if (block === undefined) {
    root.selectEnd();
    return;
  }

  const container = $isListNode(block)
    ? block.getChildren()[cursor.itemIndex ?? 0]
    : block;
  if (!$isElementNode(container)) {
    root.selectEnd();
    return;
  }
  $selectOffset(container, cursor.offset);
}

function $readBlockType(block: ElementNode | null): EditorBlockType {
  if (block === null) {
    return "paragraph";
  }
  if ($isHeadingNode(block)) {
    switch (block.getTag()) {
      case "h1":
        return "heading1";
      case "h2":
        return "heading2";
      case "h3":
        return "heading3";
      default:
        return "paragraph";
    }
  }
  if ($isQuoteNode(block)) {
    return "blockquote";
  }
  if ($isCodeNode(block)) {
    return "codeBlock";
  }
  if ($isListNode(block)) {
    return block.getListType() === "number" ? "orderedList" : "bulletList";
  }
  return "paragraph";
}

/** Reads the formatting that applies at the caret for toolbar state. */
export function $readFormattingState(): EditorFormattingState {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) {
    return EMPTY_FORMATTING_STATE;
  }

  return {
    bold: selection.hasFormat("bold"),
    italic: selection.hasFormat("italic"),
    underline: selection.hasFormat("underline"),
    inlineCode: selection.hasFormat("code"),
    blockType: $readBlockType($currentBlock(selection)),
  };
}

/**
 * Applies a block type to the selection. Re-applying the active type restores
 * a paragraph, matching the toggle behaviour of the toolbar.
 */
function $setBlockToggle(
  selection: RangeSelection,
  target: EditorBlockType,
  createBlock: () => ElementNode,
): void {
  const current = $readBlockType($currentBlock(selection));
  if ($isListNode($currentBlock(selection))) {
    $removeList();
  }
  $setBlocksType(
    selection,
    current === target ? () => $createParagraphNode() : createBlock,
  );
}

function $toggleList(
  selection: RangeSelection,
  listType: "bullet" | "number",
  target: EditorBlockType,
): void {
  const current = $readBlockType($currentBlock(selection));
  if ($isListNode($currentBlock(selection))) {
    $removeList();
  }
  if (current !== target) {
    $insertList(listType);
  }
}

export function $applyEditorCommand(command: EditorCommand): void {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) {
    return;
  }

  switch (command) {
    case "bold":
    case "italic":
    case "underline":
      selection.formatText(command);
      return;
    case "inlineCode":
      selection.formatText("code");
      return;
    case "paragraph":
      if ($isListNode($currentBlock(selection))) {
        $removeList();
      }
      $setBlocksType(selection, () => $createParagraphNode());
      return;
    case "heading1":
    case "heading2":
    case "heading3": {
      const tag =
        command === "heading1" ? "h1" : command === "heading2" ? "h2" : "h3";
      $setBlockToggle(selection, command, () => $createHeadingNode(tag));
      return;
    }
    case "blockquote":
      $setBlockToggle(selection, "blockquote", () => $createQuoteNode());
      return;
    case "codeBlock":
      $setBlockToggle(selection, "codeBlock", () => $createCodeNode());
      return;
    case "bulletList":
      $toggleList(selection, "bullet", "bulletList");
      return;
    case "orderedList":
      $toggleList(selection, "number", "orderedList");
      return;
  }
}
