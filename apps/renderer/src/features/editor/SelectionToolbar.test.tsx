// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectionToolbar } from "./SelectionToolbar.js";
import { EMPTY_FORMATTING_STATE } from "./rich-text-dom.js";

function Harness({ onCommand }: { onCommand(command: string): void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={containerRef}>
      <p>Texto del manuscrito</p>
      <SelectionToolbar
        containerRef={containerRef}
        formatting={EMPTY_FORMATTING_STATE}
        onCommand={onCommand as never}
      />
    </div>
  );
}

function stubSelection(node: Node, options: { collapsed: boolean }): void {
  const selection = {
    isCollapsed: options.collapsed,
    rangeCount: options.collapsed ? 0 : 1,
    anchorNode: node,
    focusNode: node,
    getRangeAt: () => ({
      getBoundingClientRect: () => ({
        top: 40,
        bottom: 60,
        left: 100,
        width: 80,
        right: 180,
        height: 20,
        x: 100,
        y: 40,
        toJSON: () => ({}),
      }),
    }),
  };
  vi.spyOn(document, "getSelection").mockReturnValue(
    selection as unknown as Selection,
  );
}

describe("SelectionToolbar", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("appears only while the selection inside the editor is not empty", () => {
    const { container } = render(<Harness onCommand={vi.fn()} />);
    const paragraph = container.querySelector("p")?.firstChild as Node;

    stubSelection(paragraph, { collapsed: true });
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    expect(
      screen.queryByRole("toolbar", { name: "Formato de la selección" }),
    ).toBeNull();

    stubSelection(paragraph, { collapsed: false });
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    expect(
      screen.getByRole("toolbar", { name: "Formato de la selección" }),
    ).toBeTruthy();
  });

  it("runs the shared bold command without losing the selection", () => {
    const onCommand = vi.fn();
    const { container } = render(<Harness onCommand={onCommand} />);
    const paragraph = container.querySelector("p")?.firstChild as Node;
    stubSelection(paragraph, { collapsed: false });
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });

    const bold = screen.getByRole("button", { name: "Negrita" });
    expect(fireEvent.mouseDown(bold)).toBe(false);
    fireEvent.click(bold);

    expect(onCommand).toHaveBeenCalledWith("bold");
  });

  it("ignores selections outside the editor surface", () => {
    const outside = document.createTextNode("fuera");
    document.body.appendChild(outside);
    render(<Harness onCommand={vi.fn()} />);
    stubSelection(outside, { collapsed: false });
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });

    expect(
      screen.queryByRole("toolbar", { name: "Formato de la selección" }),
    ).toBeNull();
    outside.remove();
  });
});
