import type Database from "better-sqlite3";
import {
  MAX_BINDER_SEARCH_RESULTS,
  SEARCH_HIGHLIGHT_END,
  SEARCH_HIGHLIGHT_START,
  type BinderNodeKind,
  type BinderSearchRequest,
  type BinderSearchResult,
} from "@shakespeare/shared";
import type { BinderSearchRepository } from "@shakespeare/domain";

const SNIPPET_TOKENS = 12;
const SNIPPET_ELLIPSIS = "…";

interface BinderSearchRow {
  node_id: string;
  kind: BinderNodeKind;
  title: string;
  excerpt: string;
}

/**
 * Builds an FTS5 MATCH expression from user text. Only letter and digit runs
 * survive, so FTS operators and quotes cannot be injected; each term becomes a
 * quoted prefix match and all terms must match.
 */
export function buildBinderSearchMatch(query: string): string | null {
  const terms = query.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (terms.length === 0) {
    return null;
  }

  return terms.map((term) => `"${term}"*`).join(" ");
}

export class SqliteBinderSearchRepository implements BinderSearchRepository {
  constructor(private readonly database: Database.Database) {}

  search(input: BinderSearchRequest): BinderSearchResult[] {
    const match = buildBinderSearchMatch(input.query);
    if (match === null) {
      return [];
    }

    const rows = this.database
      .prepare(
        `SELECT node_id, kind, title,
           snippet(binder_search, -1, ?, ?, ?, ?) AS excerpt
         FROM binder_search
         WHERE binder_search MATCH ? AND project_id = ?
         ORDER BY bm25(binder_search), title
         LIMIT ?`,
      )
      .all(
        SEARCH_HIGHLIGHT_START,
        SEARCH_HIGHLIGHT_END,
        SNIPPET_ELLIPSIS,
        SNIPPET_TOKENS,
        match,
        input.projectId,
        MAX_BINDER_SEARCH_RESULTS,
      ) as BinderSearchRow[];

    return rows.map((row) => ({
      nodeId: row.node_id,
      kind: row.kind,
      title: row.title,
      excerpt: row.excerpt,
    }));
  }
}
