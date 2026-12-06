import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import {
  MAX_BINDER_SEARCH_QUERY_LENGTH,
  type BinderSearchResult,
  type ShakespeareApi,
} from "@shakespeare/shared";
import { getBinderKindLabel } from "../binder/binder-types.js";
import { getErrorMessage, unwrapIpcResult } from "../../lib/ipc-result.js";
import { splitSearchExcerpt } from "./search-excerpt.js";

export const SEARCH_DEBOUNCE_MS = 300;

interface GlobalSearchOverlayProps {
  api: Pick<ShakespeareApi, "searchBinderNodes">;
  projectId: string;
  onClose: () => void;
  onSelect: (result: BinderSearchResult) => void;
}

export function GlobalSearchOverlay({
  api,
  projectId,
  onClose,
  onSelect,
}: GlobalSearchOverlayProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<BinderSearchResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const trimmedQuery = query.trim();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent): void {
      if (
        dialogRef.current !== null &&
        event.target instanceof Node &&
        !dialogRef.current.contains(event.target)
      ) {
        onClose();
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [onClose]);

  useEffect(() => {
    if (trimmedQuery === "") {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setIsSearching(true);
      api
        .searchBinderNodes({ projectId, query: trimmedQuery })
        .then((response) => {
          if (cancelled) {
            return;
          }
          setResults(unwrapIpcResult(response));
          setActiveIndex(0);
          setErrorMessage(null);
        })
        .catch((error: unknown) => {
          if (cancelled) {
            return;
          }
          setResults([]);
          setErrorMessage(getErrorMessage(error));
        })
        .finally(() => {
          if (!cancelled) {
            setIsSearching(false);
          }
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [api, projectId, trimmedQuery]);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      const result = results[activeIndex];
      if (result !== undefined) {
        event.preventDefault();
        onSelect(result);
      }
    }
  }

  const showResults = trimmedQuery !== "";

  return (
    <div className="search-overlay">
      <div
        aria-label="Búsqueda global"
        aria-modal="true"
        className="search-dialog"
        ref={dialogRef}
        role="dialog"
      >
        <input
          aria-activedescendant={
            results.length > 0 ? `search-result-${activeIndex}` : undefined
          }
          aria-controls="search-results"
          aria-label="Buscar en el proyecto"
          className="search-input"
          maxLength={MAX_BINDER_SEARCH_QUERY_LENGTH}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Buscar títulos, contenido, sinopsis y notas…"
          ref={inputRef}
          type="search"
          value={query}
        />
        <div aria-live="polite" className="search-status">
          {!showResults
            ? "Escribe para buscar."
            : isSearching
              ? "Buscando…"
              : errorMessage !== null
                ? errorMessage
                : results.length === 0
                  ? "Sin resultados."
                  : `${results.length} resultado${results.length === 1 ? "" : "s"}.`}
        </div>
        {showResults && results.length > 0 && (
          <ul
            aria-label="Resultados"
            className="search-results"
            id="search-results"
            role="listbox"
          >
            {results.map((result, index) => (
              <li key={result.nodeId} role="presentation">
                <button
                  aria-selected={index === activeIndex}
                  className="search-result"
                  id={`search-result-${index}`}
                  onClick={() => onSelect(result)}
                  onMouseEnter={() => setActiveIndex(index)}
                  role="option"
                  tabIndex={-1}
                  type="button"
                >
                  <span className="search-result-meta">
                    {getBinderKindLabel(result.kind)}
                  </span>
                  <span className="search-result-title">{result.title}</span>
                  <span className="search-result-excerpt">
                    {splitSearchExcerpt(result.excerpt).map(
                      (segment, position) =>
                        segment.highlighted ? (
                          <mark key={position}>{segment.text}</mark>
                        ) : (
                          <span key={position}>{segment.text}</span>
                        ),
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
