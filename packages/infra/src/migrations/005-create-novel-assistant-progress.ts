import type Database from "better-sqlite3";
import type { Migration } from "./001-create-scenes.js";

export const NOVEL_ASSISTANT_PROGRESS_MIGRATION = {
  version: 5,
  name: "create-novel-assistant-progress",
  up(database: Database.Database): void {
    database.exec(`
      CREATE TABLE IF NOT EXISTS novel_assistant_progress (
        project_id TEXT PRIMARY KEY,
        current_step INTEGER NOT NULL CHECK (current_step BETWEEN 1 AND 9),
        answers TEXT NOT NULL DEFAULT '{}'
          CHECK (json_valid(answers) AND json_type(answers) = 'object'),
        generated_at TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE
      );
    `);
  },
} satisfies Migration;
