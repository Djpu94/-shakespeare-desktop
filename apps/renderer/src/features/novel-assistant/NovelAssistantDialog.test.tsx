// @vitest-environment jsdom
import {
  createEmptyNovelAssistantAnswers,
  type NovelAssistantAnswers,
  type NovelAssistantProgress,
  type NovelStructureNode,
  type Project,
} from "@shakespeare/shared";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NovelAssistantDialog } from "./NovelAssistantDialog.js";

const project = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Mi novela",
  mode: "fiction",
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
} as Project;

const completeAnswers: NovelAssistantAnswers = {
  ...createEmptyNovelAssistantAnswers(),
  premise: "Premisa guardada",
  summary: "Resumen",
  synopsis: "Sinopsis",
  scenes: "Escena 1",
};

const previewNode: NovelStructureNode = {
  kind: "folder",
  title: "Plan de novela",
  content: null,
  children: [
    { kind: "document", title: "Premisa", content: "Premisa", children: [] },
  ],
};

function progress(
  overrides: Partial<NovelAssistantProgress> = {},
): NovelAssistantProgress {
  return {
    projectId: project.id,
    currentStep: 1,
    answers: createEmptyNovelAssistantAnswers(),
    generatedAt: null,
    updatedAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function createApi(initial: NovelAssistantProgress) {
  const ok = <T,>(value: T) => ({ ok: true as const, value });
  const api = {
    getNovelAssistant: vi.fn(async () => ok(initial)),
    saveNovelAssistant: vi.fn(
      async (input: { currentStep: number; answers: NovelAssistantAnswers }) =>
        ok(
          progress({
            currentStep: input.currentStep,
            answers: input.answers,
          }),
        ),
    ),
    previewNovelStructure: vi.fn(async () => ok(previewNode)),
    generateNovelStructure: vi.fn(async () =>
      ok({ rootNodeId: "root", nodeCount: 2 }),
    ),
    createBinderNode: vi.fn(async () =>
      ok({ id: "note", kind: "research", title: "Premisa" }),
    ),
  };
  Object.defineProperty(window, "shakespeare", {
    value: api,
    configurable: true,
    writable: true,
  });
  return api;
}

function renderDialog(
  onBinderChanged = vi.fn(async () => {}),
  onClose = vi.fn(),
) {
  render(
    <NovelAssistantDialog
      project={project}
      onBinderChanged={onBinderChanged}
      onClose={onClose}
    />,
  );
  return { onBinderChanged, onClose };
}

async function openStep(stepNumber: number) {
  fireEvent.click(
    await screen.findByRole("button", {
      name: new RegExp(`^${stepNumber}\\. `),
    }),
  );
}

describe("NovelAssistantDialog", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("reopens at the saved step with the saved answers", async () => {
    createApi(
      progress({
        currentStep: 3,
        answers: { ...createEmptyNovelAssistantAnswers(), characters: "Ana" },
      }),
    );
    renderDialog();

    const textbox = await screen.findByRole("textbox");
    expect((textbox as HTMLTextAreaElement).value).toBe("Ana");
    expect(
      screen
        .getByRole("button", { name: /^3\. / })
        .getAttribute("aria-current"),
    ).toBe("step");
  });

  it("saves progress with the target step when switching steps", async () => {
    const api = createApi(progress());
    renderDialog();

    await openStep(2);

    await waitFor(() =>
      expect(api.saveNovelAssistant).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: project.id, currentStep: 2 }),
      ),
    );
  });

  it("blocks confirmation and lists issues while required fields are empty", async () => {
    const api = createApi(progress({ currentStep: 9 }));
    renderDialog();

    expect(
      await screen.findByText(
        "Corrige estos campos antes de crear la estructura:",
      ),
    ).toBeTruthy();
    const confirm = screen.getByRole("button", {
      name: "Confirmar y crear estructura",
    });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    expect(api.previewNovelStructure).not.toHaveBeenCalled();
  });

  it("creates the structure only after confirmation", async () => {
    const api = createApi(
      progress({ currentStep: 9, answers: completeAnswers }),
    );
    const { onBinderChanged } = renderDialog();

    const confirm = await screen.findByRole("button", {
      name: "Confirmar y crear estructura",
    });
    await waitFor(() =>
      expect((confirm as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(api.generateNovelStructure).toHaveBeenCalledWith({
        projectId: project.id,
        answers: completeAnswers,
      }),
    );
    expect(onBinderChanged).toHaveBeenCalledTimes(1);
  });

  it("cancels on the preview step without generating anything", async () => {
    const api = createApi(
      progress({ currentStep: 9, answers: completeAnswers }),
    );
    const { onClose } = renderDialog();

    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(api.generateNovelStructure).not.toHaveBeenCalled();
  });

  it("exports the answers as a Markdown file", async () => {
    createApi(progress({ currentStep: 1, answers: completeAnswers }));
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:novela");
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    const download = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    renderDialog();

    fireEvent.click(
      await screen.findByRole("button", { name: "Exportar Markdown" }),
    );

    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    const blob = createObjectURL.mock.calls[0]?.[0] as Blob;
    expect(blob.type).toBe("text/markdown;charset=utf-8");
    expect(download).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("Respuestas exportadas como Markdown."),
    ).toBeTruthy();
  });

  it("inserts the current step as a new research note", async () => {
    const api = createApi(
      progress({ currentStep: 1, answers: completeAnswers }),
    );
    const { onBinderChanged } = renderDialog();

    fireEvent.click(
      await screen.findByRole("button", { name: "Insertar como nota" }),
    );

    await waitFor(() =>
      expect(api.createBinderNode).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: project.id,
          parentId: null,
          kind: "research",
        }),
      ),
    );
    expect(onBinderChanged).toHaveBeenCalledTimes(1);
  });
});
