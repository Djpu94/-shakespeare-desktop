import { describe, expect, it } from "vitest";
import { CodeNode } from "@lexical/code";
import { ListItemNode, ListNode } from "@lexical/list";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { createEditor } from "lexical";
import type {
  RichTextDocument,
  RichTextInline,
  RichTextMark,
} from "@shakespeare/shared";
import { RichTextDocumentSchema } from "@shakespeare/shared";
import {
  $readRichTextDraft,
  $writeRichTextDocument,
} from "./lexical-document.js";

const DOCUMENT: RichTextDocument = {
  version: 1,
  blocks: [
    { type: "heading", level: 2, content: [text("Título", [])] },
    {
      type: "paragraph",
      content: [
        text("Hola ", []),
        text("mundo", ["bold", "underline"]),
        { type: "hardBreak" },
        text("código", ["code"]),
      ],
    },
    { type: "blockquote", content: [text("Cita", ["italic"])] },
    {
      type: "bulletList",
      items: [[text("uno", [])], [text("dos", ["bold"])]],
    },
    { type: "codeBlock", text: "const x = 1;" },
  ],
};

function text(value: string, marks: RichTextMark[]): RichTextInline {
  return { type: "text", text: value, marks };
}

describe("lexical document conversion", () => {
  it("round-trips a rich text document through Lexical", () => {
    const editor = createEditor({
      namespace: "test",
      nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, CodeNode],
      onError: (error) => {
        throw error;
      },
    });

    editor.update(() => $writeRichTextDocument(DOCUMENT), { discrete: true });

    const restored = editor
      .getEditorState()
      .read(() => RichTextDocumentSchema.parse($readRichTextDraft()));

    expect(restored).toEqual(DOCUMENT);
  });
});
