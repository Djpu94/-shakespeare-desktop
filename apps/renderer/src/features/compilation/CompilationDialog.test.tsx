// @vitest-environment jsdom
import type { BinderNode, Project } from "@shakespeare/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompilationDialog } from "./CompilationDialog.js";

const project = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Mi novela",
} as Project;

const nodes = [
  { id: "folder-1", title: "Parte I", children: [] },
] as unknown as BinderNode[];

describe("CompilationDialog", () => {
  beforeEach(() => {
    Object.defineProperty(window, "shakespeare", {
      configurable: true,
      value: { onCompilationProgress: vi.fn(() => () => {}) },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("closes with Escape when no export is running", () => {
    const onClose = vi.fn();
    render(
      <CompilationDialog project={project} nodes={nodes} onClose={onClose} />,
    );

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows the preview returned by the main process", async () => {
    const previewCompilation = vi.fn(async () => ({
      ok: true,
      value: {
        title: "Mi novela",
        chapterCount: 1,
        wordCount: 42,
        entries: [
          {
            nodeId: "folder-1",
            kind: "section",
            title: "Parte I",
            depth: 0,
            headingLevel: 1,
            wordCount: 0,
          },
        ],
      },
    }));
    Object.defineProperty(window, "shakespeare", {
      configurable: true,
      value: {
        onCompilationProgress: vi.fn(() => () => {}),
        previewCompilation,
      },
    });
    render(
      <CompilationDialog project={project} nodes={nodes} onClose={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Previsualizar" }));

    expect(
      await screen.findByRole("heading", { name: "Previsualización" }),
    ).toBeTruthy();
    expect(screen.getByText("1 capítulos · 42 palabras")).toBeTruthy();
    expect(previewCompilation).toHaveBeenCalledWith({
      projectId: project.id,
      nodeIds: ["folder-1"],
    });
  });

  it("explains why export is disabled when the title is empty", () => {
    render(
      <CompilationDialog project={project} nodes={nodes} onClose={vi.fn()} />,
    );

    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "   " },
    });

    expect(
      screen.getByText("Escribe un título para poder exportar."),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Exportar" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
