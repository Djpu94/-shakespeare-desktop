import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import {
  DocumentSnapshotDetailSchema,
  DocumentSnapshotSchema,
  MAX_DOCUMENT_SNAPSHOTS_PER_NODE,
} from "@shakespeare/shared";
import type {
  BinderNode,
  CreateAutomaticDocumentSnapshotInput,
  CreateManualDocumentSnapshotInput,
  DocumentSnapshot,
  DocumentSnapshotDetail,
  DocumentSnapshotTrigger,
} from "@shakespeare/shared";
import type {
  BinderNodeRepository,
  DocumentSnapshotRepository,
} from "@shakespeare/domain";
import { ApplicationError } from "@shakespeare/domain";

interface DocumentSnapshotRow {
  id: string;
  node_id: string;
  name: string;
  trigger: string;
  content: string | null;
  created_at: string;
}

const SNAPSHOT_SUMMARY_COLUMNS = "id, node_id, name, trigger, created_at";
const AUTOMATIC_SNAPSHOT_NAMES = {
  "explicit-save": "Guardado explícito",
  "scene-close": "Cierre de escena",
} as const satisfies Record<
  CreateAutomaticDocumentSnapshotInput["trigger"],
  string
>;
const PRE_RESTORE_SNAPSHOT_NAME = "Copia de seguridad antes de restaurar";

function mapSnapshot(row: DocumentSnapshotRow): DocumentSnapshot {
  return DocumentSnapshotSchema.parse({
    id: row.id,
    nodeId: row.node_id,
    name: row.name,
    trigger: row.trigger,
    createdAt: row.created_at,
  });
}

function mapSnapshotDetail(row: DocumentSnapshotRow): DocumentSnapshotDetail {
  return DocumentSnapshotDetailSchema.parse({
    id: row.id,
    nodeId: row.node_id,
    name: row.name,
    trigger: row.trigger,
    createdAt: row.created_at,
    content: row.content,
  });
}

export class SqliteDocumentSnapshotRepository implements DocumentSnapshotRepository {
  constructor(
    private readonly database: Database.Database,
    private readonly binderNodes: BinderNodeRepository,
  ) {}

  createManual(input: CreateManualDocumentSnapshotInput): DocumentSnapshot {
    return this.database
      .transaction(() => {
        const node = this.requireSnapshotableNode(input.nodeId);
        return this.insert(node.id, input.name, "manual", node.content);
      })
      .immediate();
  }

  /**
   * Returns `null` when the latest snapshot already holds the current content,
   * so repeated explicit saves without edits do not duplicate history.
   */
  createAutomatic(
    input: CreateAutomaticDocumentSnapshotInput,
  ): DocumentSnapshot | null {
    return this.database
      .transaction(() => {
        const node = this.requireSnapshotableNode(input.nodeId);
        const latest = this.findLatestRow(node.id);
        if (latest !== undefined && latest.content === node.content) {
          return null;
        }
        return this.insert(
          node.id,
          AUTOMATIC_SNAPSHOT_NAMES[input.trigger],
          input.trigger,
          node.content,
        );
      })
      .immediate();
  }

  list(nodeId: string): DocumentSnapshot[] {
    this.requireSnapshotableNode(nodeId);
    const rows = this.database
      .prepare(
        `SELECT ${SNAPSHOT_SUMMARY_COLUMNS} FROM document_snapshots
         WHERE node_id = ?
         ORDER BY created_at DESC, rowid DESC`,
      )
      .all(nodeId) as DocumentSnapshotRow[];
    return rows.map(mapSnapshot);
  }

  get(snapshotId: string): DocumentSnapshotDetail {
    const row = this.findRowById(snapshotId);
    if (row === undefined) {
      throw new ApplicationError("NOT_FOUND", "Snapshot was not found.");
    }
    return mapSnapshotDetail(row);
  }

  /**
   * Saves a safety snapshot, restores the content, and prunes history inside
   * one transaction so an interrupted restore leaves the document untouched.
   */
  restore(snapshotId: string): BinderNode {
    return this.database
      .transaction(() => {
        const snapshot = this.findRowById(snapshotId);
        if (snapshot === undefined) {
          throw new ApplicationError("NOT_FOUND", "Snapshot was not found.");
        }
        const node = this.requireSnapshotableNode(snapshot.node_id);
        this.insert(
          node.id,
          PRE_RESTORE_SNAPSHOT_NAME,
          "pre-restore",
          node.content,
        );

        const restored = this.binderNodes.update({
          nodeId: node.id,
          content: snapshot.content,
        });
        this.prune(node.id);
        return restored;
      })
      .immediate();
  }

  private requireSnapshotableNode(nodeId: string) {
    const node = this.binderNodes.findById(nodeId);
    if (node === undefined) {
      throw new ApplicationError("NOT_FOUND", "Binder node was not found.");
    }
    if (node.kind === "folder") {
      throw new ApplicationError(
        "INVALID_OPERATION",
        "Folders cannot have snapshots.",
      );
    }
    return node;
  }

  private insert(
    nodeId: string,
    name: string,
    trigger: DocumentSnapshotTrigger,
    content: string | null,
  ): DocumentSnapshot {
    const row: DocumentSnapshotRow = {
      id: randomUUID(),
      node_id: nodeId,
      name,
      trigger,
      content,
      created_at: new Date().toISOString(),
    };
    this.database
      .prepare(
        `INSERT INTO document_snapshots (id, node_id, name, trigger, content, created_at)
         VALUES (@id, @node_id, @name, @trigger, @content, @created_at)`,
      )
      .run(row);
    this.prune(nodeId);
    return mapSnapshot(row);
  }

  /**
   * Manual snapshots rank first so they survive pruning; automatic ones are
   * dropped oldest-first and manual ones only once the cap is all manual.
   */
  private prune(nodeId: string): void {
    this.database
      .prepare(
        `DELETE FROM document_snapshots
         WHERE node_id = @nodeId
           AND id NOT IN (
             SELECT id FROM document_snapshots
             WHERE node_id = @nodeId
             ORDER BY (trigger = 'manual') DESC, created_at DESC, rowid DESC
             LIMIT @limit
           )`,
      )
      .run({ nodeId, limit: MAX_DOCUMENT_SNAPSHOTS_PER_NODE });
  }

  private findLatestRow(nodeId: string): DocumentSnapshotRow | undefined {
    return this.database
      .prepare(
        `SELECT id, node_id, name, trigger, content, created_at FROM document_snapshots
         WHERE node_id = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT 1`,
      )
      .get(nodeId) as DocumentSnapshotRow | undefined;
  }

  private findRowById(snapshotId: string): DocumentSnapshotRow | undefined {
    return this.database
      .prepare(
        `SELECT id, node_id, name, trigger, content, created_at FROM document_snapshots
         WHERE id = ?`,
      )
      .get(snapshotId) as DocumentSnapshotRow | undefined;
  }
}
