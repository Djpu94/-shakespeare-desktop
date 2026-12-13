import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { Ref } from "react";
import type { KeyboardEvent } from "react";
import { $isCodeNode, CodeNode } from "@lexical/code";
import {
  BOLD_ITALIC_STAR,
  BOLD_ITALIC_UNDERSCORE,
  BOLD_STAR,
  BOLD_UNDERSCORE,
  CODE,
  HEADING,
  INLINE_CODE,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  ORDERED_LIST,
  QUOTE,
  UNORDERED_LIST,
  type Transformer,
} from "@lexical/markdown";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import type { InitialConfigType } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ListItemNode, ListNode } from "@lexical/list";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import {
  COMMAND_PRIORITY_EDITOR,
  DROP_COMMAND,
  PASTE_COMMAND,
  $getSelection,
  $isRangeSelection,
  type EditorState,
} from "lexical";
import type { RichTextDocument } from "@shakespeare/shared";
import {
  RichTextContentError,
  RichTextDocumentSchema,
  isEmptyRichTextDocument,
} from "@shakespeare/shared";
import type { EditorCommand } from "./editor-commands.js";
import {
  EDITOR_COMMAND_DEFINITIONS,
  resolveEditorCommand,
} from "./editor-commands.js";
import type { EditorCursor } from "./cursor-position.js";
import { clampEditorCursor } from "./cursor-position.js";
import { markCurrentParagraph } from "./focus-paragraph.js";
import {
  $applyEditorCommand,
  $readEditorCursor,
  $readFormattingState,
  $readRichTextDraft,
  $restoreEditorCursor,
  $writeRichTextDocument,
} from "./lexical-document.js";
import type { EditorFormattingState } from "./rich-text-dom.js";

export interface RichTextEditorHandle {
  focus(): void;
  applyCommand(command: EditorCommand): void;
}

export interface RichTextEditorProps {
  documentId: string;
  title: string;
  initialDocument: RichTextDocument;
  initialCursor: EditorCursor | null;
  zoom: number;
  paragraphFocus?: boolean;
  describedBy?: string;
  ariaLabel?: string;
  onChange(document: RichTextDocument): void;
  onCursorChange(cursor: EditorCursor): void;
  onFormattingChange(state: EditorFormattingState): void;
  onContentError(message: string): void;
}

const EDITOR_NODES = [HeadingNode, QuoteNode, ListNode, ListItemNode, CodeNode];

const EDITOR_THEME = {
  code: "editor-code-block",
  text: { italic: "editor-italic", underline: "editor-underline" },
};

/**
 * Markdown shortcuts limited to what RichTextDocument can store: h1–h3 headings,
 * quotes, fenced code, bullet/ordered lists, and bold/italic/inline code.
 * Strikethrough, highlight, links and checklists are deliberately excluded.
 */
const MARKDOWN_SHORTCUTS: Transformer[] = [
  { ...HEADING, regExp: /^(#{1,3})\s/ },
  QUOTE,
  CODE,
  UNORDERED_LIST,
  ORDERED_LIST,
  BOLD_ITALIC_STAR,
  BOLD_ITALIC_UNDERSCORE,
  BOLD_STAR,
  BOLD_UNDERSCORE,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  INLINE_CODE,
];

/** Lexical's core keymap already applies these marks on Ctrl+B/I/U. */
const CORE_HANDLED_COMMANDS: ReadonlySet<EditorCommand> =
  new Set<EditorCommand>(["bold", "italic", "underline"]);

function describeContentError(error: unknown): string {
  if (error instanceof RichTextContentError) {
    return error.code === "CONTENT_TOO_LARGE"
      ? "El texto supera el tamaño máximo que puede guardar el editor. Reduce su extensión para seguir editando."
      : "El texto contiene una estructura que el editor no puede guardar. Revisa el contenido.";
  }

  console.error(
    JSON.stringify({
      level: "error",
      event: "editor.content_parse_failed",
      errorName: error instanceof Error ? error.name : "UnknownError",
    }),
  );
  return "No se pudo leer el contenido del editor. Vuelve a intentarlo.";
}

function selectionInside(root: HTMLElement): boolean {
  const selection = root.ownerDocument.getSelection();
  return (
    selection !== null &&
    selection.rangeCount > 0 &&
    selection.anchorNode !== null &&
    root.contains(selection.anchorNode)
  );
}

/**
 * Inserts plain text (paste and drop). Newlines start new paragraphs or list
 * items, but stay line breaks inside code blocks.
 */
function $insertPlainText(text: string): void {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) {
    return;
  }
  text.split(/\r?\n/).forEach((line, index) => {
    if (index > 0) {
      const topLevel = selection.anchor.getNode().getTopLevelElement();
      if ($isCodeNode(topLevel)) {
        selection.insertLineBreak();
      } else {
        selection.insertParagraph();
      }
    }
    if (line.length > 0) {
      selection.insertRawText(line);
    }
  });
}

interface RichTextEditorBodyProps extends RichTextEditorProps {
  handleRef: Ref<RichTextEditorHandle>;
}

function RichTextEditorBody({
  handleRef,
  documentId,
  title,
  initialDocument,
  initialCursor,
  zoom,
  paragraphFocus = false,
  describedBy,
  ariaLabel,
  onChange,
  onCursorChange,
  onFormattingChange,
  onContentError,
}: RichTextEditorBodyProps) {
  const [editor] = useLexicalComposerContext();
  const [isEmpty, setIsEmpty] = useState(() =>
    isEmptyRichTextDocument(initialDocument),
  );
  const pendingCursorRef = useRef<EditorCursor | null>(initialCursor);

  const latestRef = useRef({
    onChange,
    onCursorChange,
    onFormattingChange,
    onContentError,
    paragraphFocus,
  });
  latestRef.current = {
    onChange,
    onCursorChange,
    onFormattingChange,
    onContentError,
    paragraphFocus,
  };

  useEffect(() => {
    const root = editor.getRootElement();
    if (root !== null) {
      markCurrentParagraph(root, paragraphFocus);
    }
  }, [editor, paragraphFocus]);

  useEffect(() => {
    // The component is keyed by document id; this effect runs once per mount.
    const cursor =
      initialCursor === null
        ? null
        : clampEditorCursor(initialDocument, initialCursor);
    pendingCursorRef.current = cursor;
    if (cursor !== null) {
      editor.update(() => $restoreEditorCursor(cursor), {
        tag: "history-merge",
      });
    }
  }, []);

  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) => {
        const root = editor.getRootElement();
        if (root === null) {
          return;
        }
        markCurrentParagraph(root, latestRef.current.paragraphFocus);
        if (!selectionInside(root)) {
          return;
        }

        const { cursor, formatting } = editorState.read(() => ({
          cursor: $readEditorCursor(),
          formatting: $readFormattingState(),
        }));
        if (cursor !== null && pendingCursorRef.current === null) {
          latestRef.current.onCursorChange(cursor);
        }
        latestRef.current.onFormattingChange(formatting);
      }),
    [editor],
  );

  useEffect(() => {
    const removePaste = editor.registerCommand(
      PASTE_COMMAND,
      (event) => {
        if (!(event instanceof ClipboardEvent)) {
          return false;
        }
        event.preventDefault();
        const text = event.clipboardData?.getData("text/plain") ?? "";
        if (text.length > 0) {
          $insertPlainText(text);
        }
        return true;
      },
      COMMAND_PRIORITY_EDITOR,
    );
    const removeDrop = editor.registerCommand(
      DROP_COMMAND,
      (event) => {
        event.preventDefault();
        const text = event.dataTransfer?.getData("text/plain") ?? "";
        if (text.length > 0) {
          $insertPlainText(text);
        }
        return true;
      },
      COMMAND_PRIORITY_EDITOR,
    );
    return () => {
      removePaste();
      removeDrop();
    };
  }, [editor]);

  useImperativeHandle(
    handleRef,
    () => ({
      focus(): void {
        editor.focus();
      },
      applyCommand(command: EditorCommand): void {
        editor.focus();
        editor.update(() => $applyEditorCommand(command));
      },
    }),
    [editor],
  );

  function emitDocument(editorState: EditorState): void {
    try {
      const document = RichTextDocumentSchema.parse(
        editorState.read(() => $readRichTextDraft()),
      );
      setIsEmpty(isEmptyRichTextDocument(document));
      latestRef.current.onChange(document);
    } catch (error) {
      latestRef.current.onContentError(describeContentError(error));
    }
  }

  function handleFocus(): void {
    const root = editor.getRootElement();
    if (root === null || selectionInside(root)) {
      pendingCursorRef.current = null;
      return;
    }

    const cursor = pendingCursorRef.current;
    if (cursor !== null) {
      pendingCursorRef.current = null;
      editor.update(() => $restoreEditorCursor(cursor), {
        tag: "history-merge",
      });
    }
  }

  function handleBlur(): void {
    const cursor = editor.getEditorState().read(() => $readEditorCursor());
    if (cursor !== null) {
      latestRef.current.onCursorChange(cursor);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const command = resolveEditorCommand({
      key: event.key,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      isComposing: event.nativeEvent.isComposing,
    });
    if (command === null || CORE_HANDLED_COMMANDS.has(command)) {
      return;
    }

    event.preventDefault();
    editor.update(() => $applyEditorCommand(command));
  }

  return (
    <>
      <RichTextPlugin
        contentEditable={
          <ContentEditable
            aria-describedby={describedBy}
            aria-keyshortcuts={EDITOR_COMMAND_DEFINITIONS.map(
              (definition) => definition.ariaKeyShortcut,
            ).join(" ")}
            aria-label={ariaLabel ?? `Contenido de ${title}`}
            aria-multiline="true"
            autoCapitalize="sentences"
            className="editor-surface"
            data-document-id={documentId}
            data-empty={isEmpty}
            data-placeholder="Empieza a escribir aquí…"
            onBlur={handleBlur}
            onFocus={handleFocus}
            onKeyDown={handleKeyDown}
            spellCheck
            style={{ fontSize: `${zoom}%` }}
          />
        }
        ErrorBoundary={LexicalErrorBoundary}
      />
      <HistoryPlugin />
      <ListPlugin />
      <MarkdownShortcutPlugin transformers={MARKDOWN_SHORTCUTS} />
      <OnChangePlugin
        ignoreSelectionChange
        onChange={(editorState: EditorState) => emitDocument(editorState)}
      />
    </>
  );
}

/**
 * Rich-text editor backed by Lexical. The editor state is converted to and from
 * the validated content contract: every edit is parsed back into a
 * RichTextDocument before it reaches the autosave controller.
 */
export const RichTextEditor = forwardRef<
  RichTextEditorHandle,
  RichTextEditorProps
>(function RichTextEditor(props, ref) {
  const onContentErrorRef = useRef(props.onContentError);
  onContentErrorRef.current = props.onContentError;

  const [initialConfig] = useState<InitialConfigType>(() => ({
    namespace: "shakespeare-rich-text",
    nodes: EDITOR_NODES,
    editable: true,
    theme: EDITOR_THEME,
    editorState: () => {
      $writeRichTextDocument(props.initialDocument);
    },
    onError: (error: Error) => {
      onContentErrorRef.current(describeContentError(error));
    },
  }));

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <RichTextEditorBody {...props} handleRef={ref} />
    </LexicalComposer>
  );
});
