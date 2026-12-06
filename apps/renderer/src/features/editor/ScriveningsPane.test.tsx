// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { createRef, useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BinderNode } from "@shakespeare/shared";
import type { EditorApi } from "./editor-api.js";
import { ScriveningsPane, type ScriveningsHandle } from "./ScriveningsPane.js";

const segmentFlushResults = vi.hoisted(() => new Map<string, boolean>());
const segmentCommands = vi.hoisted(
  () => [] as { nodeId: string; command: string }[],
);

vi.mock("./ScriveningsSegmentEditor.js", () => ({
  ScriveningsSegmentEditor: ({
    segment,
    registerHandle,
  }: {
    segment: { node: BinderNode };
    registerHandle(nodeId: string, handle: unknown): void;
  }) => {
    useEffect(() => {
      const nodeId = segment.node.id;
      registerHandle(nodeId, {
        flush: async () => segmentFlushResults.get(nodeId) ?? true,
        flushForClose: () => true,
        hasPendingChanges: () => false,
        applyCommand: (command: string) =>
          segmentCommands.push({ nodeId, command }),
      });
      return () => registerHandle(nodeId, null);
    }, [segment.node.id, registerHandle]);
    return <div>{segment.node.title}</div>;
  },
}));

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const FOLDER_ID = "22222222-2222-4222-8222-222222222222";
const FIRST_SCENE_ID = "33333333-3333-4333-8333-333333333333";
const SECOND_SCENE_ID = "44444444-4444-4444-8444-444444444444";

function createNode(
  id: string,
  kind: BinderNode["kind"],
  title: string,
  position: number,
): BinderNode {
  const timestamp = "2026-01-01T00:00:00.000Z";
  return {
    id,
    projectId: PROJECT_ID,
    parentId: kind === "folder" && id === FOLDER_ID ? null : FOLDER_ID,
    kind,
    title,
    position,
    content: kind === "folder" ? null : "",
    metadata: {},
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function renderPane(
  onExplicitSave: (nodeIds: string[]) => Promise<void>,
  options: {
    focusedNodeId?: string | null;
    onFocusSegment?: (nodeId: string) => void;
    toolbarVisible?: boolean;
    onToggleToolbar?: () => void;
  } = {},
) {
  const folder = createNode(FOLDER_ID, "folder", "Capítulos", 0);
  const nodes = [
    folder,
    createNode(FIRST_SCENE_ID, "scene", "Escena uno", 0),
    createNode(SECOND_SCENE_ID, "scene", "Escena dos", 1),
  ];
  const ref = createRef<ScriveningsHandle>();
  render(
    <ScriveningsPane
      api={{} as EditorApi}
      focusedNodeId={options.focusedNodeId ?? null}
      folder={folder}
      nodes={nodes}
      onClose={() => undefined}
      onExplicitSave={onExplicitSave}
      onFocusSegment={options.onFocusSegment ?? (() => undefined)}
      onNodeUpdated={() => undefined}
      onToggleToolbar={options.onToggleToolbar ?? (() => undefined)}
      ref={ref}
      toolbarVisible={options.toolbarVisible ?? true}
      zoom={100}
    />,
  );
  return ref;
}

afterEach(() => {
  cleanup();
});

describe("ScriveningsPane explicit save", () => {
  it("records explicit-save snapshots only for segments that saved successfully", async () => {
    segmentFlushResults.clear();
    segmentFlushResults.set(SECOND_SCENE_ID, false);
    const onExplicitSave = vi
      .fn<(nodeIds: string[]) => Promise<void>>()
      .mockResolvedValue(undefined);
    const ref = renderPane(onExplicitSave);

    let saved = true;
    await act(async () => {
      saved = (await ref.current?.saveExplicitly()) ?? true;
    });

    expect(saved).toBe(false);
    expect(onExplicitSave).toHaveBeenCalledWith([FIRST_SCENE_ID]);
  });

  it("never records snapshots from the internal flush", async () => {
    segmentFlushResults.clear();
    const onExplicitSave = vi
      .fn<(nodeIds: string[]) => Promise<void>>()
      .mockResolvedValue(undefined);
    const ref = renderPane(onExplicitSave);

    await act(async () => {
      await ref.current?.flush();
    });

    expect(onExplicitSave).not.toHaveBeenCalled();
  });
});

describe("ScriveningsPane formatting toolbar", () => {
  it("renders the shared formatting toolbar when visible", () => {
    segmentFlushResults.clear();
    renderPane(
      vi
        .fn<(nodeIds: string[]) => Promise<void>>()
        .mockResolvedValue(undefined),
      { focusedNodeId: FIRST_SCENE_ID },
    );

    expect(
      document.querySelector('[aria-label="Formato del texto"]'),
    ).not.toBeNull();
  });

  it("hides the toolbar and delegates the toggle when the header button is pressed", async () => {
    segmentFlushResults.clear();
    const onToggleToolbar = vi.fn<() => void>();
    renderPane(
      vi
        .fn<(nodeIds: string[]) => Promise<void>>()
        .mockResolvedValue(undefined),
      { toolbarVisible: false, onToggleToolbar },
    );

    expect(
      document.querySelector('[aria-label="Formato del texto"]'),
    ).toBeNull();
    const toggle = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Mostrar barra",
    );
    await act(async () => {
      toggle?.click();
    });

    expect(onToggleToolbar).toHaveBeenCalledTimes(1);
  });

  it("applies toolbar commands only to the focused segment", async () => {
    segmentFlushResults.clear();
    segmentCommands.length = 0;
    renderPane(
      vi
        .fn<(nodeIds: string[]) => Promise<void>>()
        .mockResolvedValue(undefined),
      { focusedNodeId: SECOND_SCENE_ID },
    );

    const firstButton = document.querySelector<HTMLButtonElement>(
      '[aria-label="Formato del texto"] button',
    );
    await act(async () => {
      firstButton?.click();
    });

    expect(segmentCommands).toHaveLength(1);
    expect(segmentCommands[0]?.nodeId).toBe(SECOND_SCENE_ID);
  });
});

describe("ScriveningsPane inspector focus", () => {
  it("reports the first segment as focused when none is focused yet", () => {
    segmentFlushResults.clear();
    const onFocusSegment = vi.fn<(nodeId: string) => void>();
    renderPane(
      vi
        .fn<(nodeIds: string[]) => Promise<void>>()
        .mockResolvedValue(undefined),
      {
        focusedNodeId: null,
        onFocusSegment,
      },
    );

    expect(onFocusSegment).toHaveBeenCalledWith(FIRST_SCENE_ID);
  });

  it("keeps the last focused segment when it is still visible", () => {
    segmentFlushResults.clear();
    const onFocusSegment = vi.fn<(nodeId: string) => void>();
    renderPane(
      vi
        .fn<(nodeIds: string[]) => Promise<void>>()
        .mockResolvedValue(undefined),
      {
        focusedNodeId: SECOND_SCENE_ID,
        onFocusSegment,
      },
    );

    expect(onFocusSegment).not.toHaveBeenCalled();
  });
});
