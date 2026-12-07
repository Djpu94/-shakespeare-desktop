import { useEffect, useState, type RefObject } from "react";
import type { EditorCommand } from "./editor-commands.js";
import type { EditorFormattingState } from "./rich-text-dom.js";
import { computeSelectionToolbarPosition } from "./selection-toolbar-position.js";

interface SelectionToolbarProps {
  containerRef: RefObject<HTMLElement | null>;
  formatting: EditorFormattingState;
  onCommand(command: EditorCommand): void;
}

interface ToolbarState {
  readonly top: number;
  readonly left: number;
}

const TOOLBAR_HEIGHT = 36;

/**
 * Floating inline formatting bar shown only while a non-empty selection
 * exists inside the editor surface. It reuses the editor commands, so
 * keyboard shortcuts and the fixed toolbar keep the same behavior.
 */
export function SelectionToolbar({
  containerRef,
  formatting,
  onCommand,
}: SelectionToolbarProps) {
  const [state, setState] = useState<ToolbarState | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }
    const ownerDocument = container.ownerDocument;

    function update(): void {
      const current = containerRef.current;
      const selection = ownerDocument.getSelection();
      if (
        current === null ||
        selection === null ||
        selection.isCollapsed ||
        selection.rangeCount === 0 ||
        !(
          current.contains(selection.anchorNode) ||
          current.contains(selection.focusNode)
        )
      ) {
        setState(null);
        return;
      }
      const selectionRect = selection
        .getRangeAt(0)
        .getBoundingClientRect();
      const position = computeSelectionToolbarPosition(
        selectionRect,
        current.getBoundingClientRect(),
        TOOLBAR_HEIGHT,
      );
      setState(position);
    }

    function hide(): void {
      setState(null);
    }

    ownerDocument.addEventListener("selectionchange", update);
    ownerDocument.addEventListener("scroll", hide, true);
    return () => {
      ownerDocument.removeEventListener("selectionchange", update);
      ownerDocument.removeEventListener("scroll", hide, true);
    };
  }, [containerRef]);

  if (state === null) {
    return null;
  }

  return (
    <div
      aria-label="Formato de la selección"
      className="selection-toolbar"
      role="toolbar"
      style={{ top: state.top, left: state.left }}
    >
      <button
        aria-label="Negrita"
        aria-pressed={formatting.bold}
        className={formatting.bold ? "editor-tool is-active" : "editor-tool"}
        onClick={() => onCommand("bold")}
        onMouseDown={(event) => event.preventDefault()}
        title="Negrita (Ctrl+B)"
        type="button"
      >
        <span aria-hidden="true">B</span>
      </button>
      <button
        aria-label="Cursiva"
        aria-pressed={formatting.italic}
        className={formatting.italic ? "editor-tool is-active" : "editor-tool"}
        onClick={() => onCommand("italic")}
        onMouseDown={(event) => event.preventDefault()}
        title="Cursiva (Ctrl+I)"
        type="button"
      >
        <span aria-hidden="true">I</span>
      </button>
    </div>
  );
}
