// @vitest-environment jsdom
import {
  SEARCH_HIGHLIGHT_END,
  SEARCH_HIGHLIGHT_START,
  type BinderSearchResult,
  type ShakespeareApi,
} from "@shakespeare/shared";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GlobalSearchOverlay,
  SEARCH_DEBOUNCE_MS,
} from "./GlobalSearchOverlay.js";
import { splitSearchExcerpt } from "./search-excerpt.js";

const PROJECT_ID = "20000000-0000-4000-8000-000000000001";
const ALFA_ID = "30000000-0000-4000-8000-0000000000a1";
const BETA_ID = "30000000-0000-4000-8000-0000000000b2";

const RESULTS: BinderSearchResult[] = [
  {
    nodeId: ALFA_ID,
    kind: "scene",
    title: "Alfa",
    excerpt: `Llueve sobre ${SEARCH_HIGHLIGHT_START}Madrid${SEARCH_HIGHLIGHT_END}`,
  },
  {
    nodeId: BETA_ID,
    kind: "character",
    title: "<img src=x onerror=alert(1)>",
    excerpt: "<b>texto</b> neutro",
  },
];

function createApi(
  searchBinderNodes: ShakespeareApi["searchBinderNodes"] = vi.fn(async () => ({
    ok: true as const,
    value: RESULTS,
  })),
): Pick<ShakespeareApi, "searchBinderNodes"> {
  return { searchBinderNodes };
}

async function typeQuery(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function renderOverlay(
  api = createApi(),
  onClose = vi.fn(),
  onSelect = vi.fn(),
) {
  render(
    <GlobalSearchOverlay
      api={api}
      onClose={onClose}
      onSelect={onSelect}
      projectId={PROJECT_ID}
    />,
  );
  return { api, onClose, onSelect, input: screen.getByRole("searchbox") };
}

describe("GlobalSearchOverlay", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("debounces queries by 300 ms and sends the trimmed query once", async () => {
    const { api, input } = renderOverlay();

    await typeQuery(input, "Mad");
    await advance(SEARCH_DEBOUNCE_MS - 100);
    await typeQuery(input, "Madrid  ");
    await advance(SEARCH_DEBOUNCE_MS - 1);
    expect(api.searchBinderNodes).not.toHaveBeenCalled();

    await advance(1);
    expect(api.searchBinderNodes).toHaveBeenCalledTimes(1);
    expect(api.searchBinderNodes).toHaveBeenCalledWith({
      projectId: PROJECT_ID,
      query: "Madrid",
    });
  });

  it("does not query for blank input", async () => {
    const { api, input } = renderOverlay();

    await typeQuery(input, "   ");
    await advance(SEARCH_DEBOUNCE_MS * 2);

    expect(api.searchBinderNodes).not.toHaveBeenCalled();
    expect(screen.getByText("Escribe para buscar.")).toBeTruthy();
  });

  it("renders matches as highlighted text and never as HTML", async () => {
    const { input } = renderOverlay();

    await typeQuery(input, "madrid");
    await advance(SEARCH_DEBOUNCE_MS);

    const list = screen.getByRole("listbox", { name: "Resultados" });
    expect(within(list).getByText("Madrid").tagName).toBe("MARK");
    expect(within(list).getByText("Alfa")).toBeTruthy();
    expect(within(list).getByText("Escena")).toBeTruthy();
    expect(within(list).getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(list.querySelector("img")).toBeNull();
    expect(list.querySelector("b")).toBeNull();
  });

  it("moves the active result with arrow keys and opens it on Enter", async () => {
    const { input, onSelect } = renderOverlay();

    await typeQuery(input, "madrid");
    await advance(SEARCH_DEBOUNCE_MS);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(RESULTS[1]);
  });

  it("closes on Escape and on pointer down outside the dialog", async () => {
    const { input, onClose } = renderOverlay();

    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("shows a safe message when the search fails", async () => {
    const api = createApi(
      vi.fn(async () => ({
        ok: false as const,
        error: { code: "validation_failed", message: "Consulta no válida." },
      })),
    );
    const { input } = renderOverlay(api);

    await typeQuery(input, "x");
    await advance(SEARCH_DEBOUNCE_MS);

    expect(screen.getByText("Consulta no válida.")).toBeTruthy();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("splits excerpts only at highlight markers", () => {
    expect(
      splitSearchExcerpt(
        `a ${SEARCH_HIGHLIGHT_START}b${SEARCH_HIGHLIGHT_END} <i>c</i>`,
      ),
    ).toEqual([
      { text: "a ", highlighted: false },
      { text: "b", highlighted: true },
      { text: " <i>c</i>", highlighted: false },
    ]);
    expect(splitSearchExcerpt("")).toEqual([]);
  });
});
