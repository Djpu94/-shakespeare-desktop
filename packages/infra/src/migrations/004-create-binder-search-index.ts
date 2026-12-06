import type Database from "better-sqlite3";
import type { Migration } from "./001-create-scenes.js";
import {
  replaceBinderSearchEntry,
  type SearchableBinderNode,
} from "../binder-search-index.js";

interface BinderNodeSearchRow {
  id: string;
  project_id: string;
  kind: SearchableBinderNode["kind"];
  title: string;
  content: string | null;
  metadata: string;
}

export const BINDER_SEARCH_MIGRATION = {
  version: 4,
  name: "create-binder-search-index",
  up(database: Database.Database): void {
    database.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS binder_search USING fts5 (
        node_id UNINDEXED,
        project_id UNINDEXED,
        kind UNINDEXED,
        title,
        synopsis,
        notes,
        body,
        tokenize = 'unicode61 remove_diacritics 2'
      );

      CREATE TRIGGER IF NOT EXISTS binder_nodes_search_after_delete
      AFTER DELETE ON binder_nodes
      BEGIN
        DELETE FROM binder_search WHERE node_id = old.id;
      END;
    `);

    const rows = database
      .prepare(
        "SELECT id, project_id, kind, title, content, metadata FROM binder_nodes",
      )
      .all() as BinderNodeSearchRow[];

    for (const row of rows) {
      replaceBinderSearchEntry(database, {
        id: row.id,
        projectId: row.project_id,
        kind: row.kind,
        title: row.title,
        content: row.content,
        metadata: JSON.parse(row.metadata) as unknown,
      });
    }
  },
} satisfies Migration;
