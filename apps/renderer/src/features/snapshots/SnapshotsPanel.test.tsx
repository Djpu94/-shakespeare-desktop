// @vitest-environment jsdom
import {
  plainTextToRichTextDocument,
  serializeRichTextContent,
  type DocumentSnapshot,
  type DocumentSnapshotDetail,
} from "@shakespeare/shared";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SnapshotsPanel } from "./SnapshotsPanel.js";
import type { SnapshotApi } from "./use-document-snapshots.js";

const NODE_ID = "11111111-1111-4111-8111-111111111111";
const NEWER_ID = "33333333-3333-4333-8333-333333333333";
const OLDER_ID = "44444444-4444-4444-8444-444444444444";

function snapshotOf(
  id: string,
  name: string,
  createdAt: string,
): DocumentSnapshot {
  return {
    id,
    nodeId: NODE_ID,
    name,
    trigger: "manual",
    createdAt,
  };
}

const NEWER = snapshotOf(NEWER_ID, "Versión nueva", "2024-02-01T10:00:00.000Z");
const OLDER = snapshotOf(
  OLDER_ID,
  "Versión antigua",
  "2024-01-01T10:00:00.000Z",
);

function detailOf(
  snapshot: DocumentSnapshot,
  text: string,
): DocumentSnapshotDetail {
  return {
    ...snapshot,
    content: serializeRichTextContent(plainTextToRichTextDocument(text)),
  };
}

function createApi(overrides: Partial<SnapshotApi> = {}) {
  const api = {
    createDocumentSnapshot: vi.fn(async (input: { name: string }) => ({
      ok: true as const,
      value: snapshotOf(
        "55555555-5555-4555-8555-555555555555",
        input.name,
        "2024-03-01T00:00:00.000Z",
      ),
    })),
    listDocumentSnapshots: vi.fn(async () => ({
      ok: true as const,
      value: [NEWER, OLDER],
    })),
    getDocumentSnapshot: vi.fn(async (id: string) => ({
      ok: true as const,
      value: detailOf(id === NEWER_ID ? NEWER : OLDER, "Texto del snapshot"),
    })),
    ...overrides,
  };
  return api;
}

function renderPanel(
  api: ReturnType<typeof createApi>,
  onRestore = vi.fn(async () => true),
) {
  render(
    <SnapshotsPanel
      api={api as unknown as SnapshotApi}
      nodeId={NODE_ID}
      onRestore={onRestore}
      revision={0}
      snapshotError={null}
    />,
  );
  return { onRestore };
}

describe("SnapshotsPanel", () => {
  afterEach(() => {
    cleanup();
  });

  it("creates a manual snapshot with the trimmed name and reloads the list", async () => {
    const api = createApi();
    renderPanel(api);
    await screen.findByText("Versión nueva");

    fireEvent.change(screen.getByLabelText("Nombre del snapshot"), {
      target: { value: "  Antes del capítulo  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crear snapshot" }));

    await waitFor(() =>
      expect(api.createDocumentSnapshot).toHaveBeenCalledWith({
        nodeId: NODE_ID,
        name: "Antes del capítulo",
      }),
    );
    await waitFor(() =>
      expect(api.listDocumentSnapshots).toHaveBeenCalledTimes(2),
    );
  });

  it("lists snapshots in the order the repository returns them, newest first", async () => {
    renderPanel(createApi());

    const items = await screen.findAllByRole("listitem");
    expect(items[0]?.textContent).toContain("Versión nueva");
    expect(items[1]?.textContent).toContain("Versión antigua");
    expect(
      screen.getByText("2 de 50 snapshots.", { exact: false }),
    ).toBeTruthy();
  });

  it("previews a snapshot read-only without restoring it", async () => {
    const api = createApi();
    const { onRestore } = renderPanel(api);
    await screen.findByText("Versión nueva");

    fireEvent.click(screen.getAllByRole("button", { name: "Ver" })[0]!);

    expect(await screen.findByText("Texto del snapshot")).toBeTruthy();
    expect(api.getDocumentSnapshot).toHaveBeenCalledWith(NEWER_ID);
    expect(onRestore).not.toHaveBeenCalled();
    expect(api.createDocumentSnapshot).not.toHaveBeenCalled();
    const body = screen.getByRole("document", { name: /Versión nueva/ });
    expect(body.getAttribute("aria-readonly")).toBe("true");
  });

  it("requires confirmation before restoring and does nothing on cancel", async () => {
    const { onRestore } = renderPanel(createApi());
    await screen.findByText("Versión antigua");

    fireEvent.click(screen.getAllByRole("button", { name: "Restaurar" })[1]!);
    const dialog = screen.getByRole("alertdialog", {
      name: "Confirmar restauración",
    });
    expect(dialog.textContent).toContain("Versión antigua");
    expect(onRestore).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onRestore).not.toHaveBeenCalled();
  });

  it("restores only after the user confirms", async () => {
    const { onRestore } = renderPanel(createApi());
    await screen.findByText("Versión antigua");

    fireEvent.click(screen.getAllByRole("button", { name: "Restaurar" })[1]!);
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Restaurar" }));

    await waitFor(() => expect(onRestore).toHaveBeenCalledWith(OLDER_ID));
  });

  it("shows an error when creating a snapshot fails", async () => {
    const api = createApi({
      createDocumentSnapshot: vi.fn(async () => ({
        ok: false as const,
        error: { code: "INTERNAL_ERROR", message: "boom" },
      })),
    });
    renderPanel(api);
    await screen.findByText("Versión nueva");

    fireEvent.change(screen.getByLabelText("Nombre del snapshot"), {
      target: { value: "Intento" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crear snapshot" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByLabelText("Nombre del snapshot")).toHaveProperty(
      "value",
      "Intento",
    );
  });
});
