import type Database from "better-sqlite3";
import type { Migration } from "./001-create-scenes.js";

export const DOCUMENT_SNAPSHOTS_MIGRATION = {
  version: 3,
  name: "create-document-snapshots",
  up(database: Database.Database): void {
    database.exec(`
      CREATE TABLE IF NOT EXISTS document_snapshots (
        id TEXT PRIMARY KEY,
        node_id TEXT NOT NULL,
        name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
        trigger TEXT NOT NULL CHECK (
          trigger IN ('manual', 'explicit-save', 'scene-close', 'pre-restore')
        ),
        content TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (node_id) REFERENCES binder_nodes (id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_document_snapshots_node
        ON document_snapshots (node_id, created_at DESC);
    `);
  },
} satisfies Migration;
