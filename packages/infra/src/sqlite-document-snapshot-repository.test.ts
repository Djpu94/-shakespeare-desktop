import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { ApplicationError } from "@shakespeare/domain";
import { MAX_DOCUMENT_SNAPSHOTS_PER_NODE } from "@shakespeare/shared";
import { migrateDatabase } from "./migrate-database.js";
import { SqliteBinderNodeRepository } from "./sqlite-binder-node-repository.js";
import { SqliteDocumentSnapshotRepository } from "./sqlite-document-snapshot-repository.js";
import { SqliteProjectRepository } from "./sqlite-project-repository.js";

describe("SQLite document snapshot repository", () => {
  const databases: Database.Database[] = [];

  function createRepositories() {
    const database = new Database(":memory:");
    databases.push(database);
    migrateDatabase(database);
    const binderNodeRepository = new SqliteBinderNodeRepository(database);
    const snapshotRepository = new SqliteDocumentSnapshotRepository(
      database,
      binderNodeRepository,
    );
    const project = new SqliteProjectRepository(database).create({
      name: "Novel",
      mode: "fiction",
    });
    const scene = binderNodeRepository.create({
      projectId: project.id,
      parentId: null,
      kind: "scene",
      title: "Capítulo 1",
      content: "Versión inicial",
      metadata: {},
    });
    return { database, binderNodeRepository, snapshotRepository, scene };
  }

  afterEach(() => {
    for (const database of databases.splice(0)) {
      database.close();
    }
  });

  it("creates manual snapshots and lists them newest first", () => {
    const { snapshotRepository, scene } = createRepositories();

    const first = snapshotRepository.createManual({
      nodeId: scene.id,
      name: "Primera",
    });
    const second = snapshotRepository.createManual({
      nodeId: scene.id,
      name: "Segunda",
    });

    expect(snapshotRepository.list(scene.id).map((item) => item.id)).toEqual([
      second.id,
      first.id,
    ]);
    expect(first.trigger).toBe("manual");
  });

  it("creates automatic snapshots only when content changed since the latest one", () => {
    const { binderNodeRepository, snapshotRepository, scene } =
      createRepositories();

    const saved = snapshotRepository.createAutomatic({
      nodeId: scene.id,
      trigger: "explicit-save",
    });
    const repeated = snapshotRepository.createAutomatic({
      nodeId: scene.id,
      trigger: "explicit-save",
    });
    binderNodeRepository.update({ nodeId: scene.id, content: "Versión nueva" });
    const afterEdit = snapshotRepository.createAutomatic({
      nodeId: scene.id,
      trigger: "scene-close",
    });

    expect(saved?.trigger).toBe("explicit-save");
    expect(repeated).toBeNull();
    expect(afterEdit?.trigger).toBe("scene-close");
    expect(snapshotRepository.list(scene.id)).toHaveLength(2);
  });

  it("keeps at most the newest 50 snapshots per scene", () => {
    const { snapshotRepository, scene } = createRepositories();
    const total = MAX_DOCUMENT_SNAPSHOTS_PER_NODE + 2;
    const created = Array.from({ length: total }, (_, index) =>
      snapshotRepository.createManual({
        nodeId: scene.id,
        name: `Copia ${index}`,
      }),
    );

    const listed = snapshotRepository.list(scene.id);

    expect(listed).toHaveLength(MAX_DOCUMENT_SNAPSHOTS_PER_NODE);
    expect(listed[0]?.id).toBe(created.at(-1)?.id);
    expect(listed.some((item) => item.id === created[0]?.id)).toBe(false);
  });

  it("prunes automatic snapshots before manual ones", () => {
    const { binderNodeRepository, snapshotRepository, scene } =
      createRepositories();
    const manual = snapshotRepository.createManual({
      nodeId: scene.id,
      name: "Antes del cambio grande",
    });

    for (let index = 0; index < MAX_DOCUMENT_SNAPSHOTS_PER_NODE; index += 1) {
      binderNodeRepository.update({
        nodeId: scene.id,
        content: `Revisión ${index}`,
      });
      snapshotRepository.createAutomatic({
        nodeId: scene.id,
        trigger: "scene-close",
      });
    }

    const listed = snapshotRepository.list(scene.id);

    expect(listed).toHaveLength(MAX_DOCUMENT_SNAPSHOTS_PER_NODE);
    expect(listed.some((item) => item.id === manual.id)).toBe(true);
  });

  it("previews snapshot content without mutating the document or history", () => {
    const { binderNodeRepository, snapshotRepository, scene } =
      createRepositories();
    const snapshot = snapshotRepository.createManual({
      nodeId: scene.id,
      name: "Antes",
    });
    binderNodeRepository.update({ nodeId: scene.id, content: "Cambio" });

    const preview = snapshotRepository.get(snapshot.id);

    expect(preview.content).toBe("Versión inicial");
    expect(binderNodeRepository.findById(scene.id)?.content).toBe("Cambio");
    expect(snapshotRepository.list(scene.id)).toHaveLength(1);
  });

  it("restores content after saving a safety snapshot of the previous text", () => {
    const { binderNodeRepository, snapshotRepository, scene } =
      createRepositories();
    const snapshot = snapshotRepository.createManual({
      nodeId: scene.id,
      name: "Original",
    });
    binderNodeRepository.update({ nodeId: scene.id, content: "Reescrito" });

    const restored = snapshotRepository.restore(snapshot.id);

    const history = snapshotRepository.list(scene.id);
    expect(restored.content).toBe("Versión inicial");
    expect(binderNodeRepository.findById(scene.id)?.content).toBe(
      "Versión inicial",
    );
    expect(history[0]?.trigger).toBe("pre-restore");
    expect(snapshotRepository.get(history[0]!.id).content).toBe("Reescrito");
  });

  it("rolls back the safety snapshot when the restore write fails", () => {
    const { database, binderNodeRepository, snapshotRepository, scene } =
      createRepositories();
    const snapshot = snapshotRepository.createManual({
      nodeId: scene.id,
      name: "Original",
    });
    binderNodeRepository.update({ nodeId: scene.id, content: "Reescrito" });
    database.exec(`
      CREATE TRIGGER fail_restore BEFORE UPDATE OF content ON binder_nodes
      BEGIN
        SELECT RAISE(ABORT, 'simulated interruption');
      END;
    `);

    expect(() => snapshotRepository.restore(snapshot.id)).toThrow(
      /simulated interruption/,
    );

    expect(binderNodeRepository.findById(scene.id)?.content).toBe("Reescrito");
    expect(snapshotRepository.list(scene.id)).toHaveLength(1);
  });

  it("deletes snapshots together with their scene", () => {
    const { binderNodeRepository, database, snapshotRepository, scene } =
      createRepositories();
    snapshotRepository.createManual({ nodeId: scene.id, name: "Antes" });

    binderNodeRepository.delete(scene.id);

    const remaining = database
      .prepare("SELECT COUNT(*) AS total FROM document_snapshots")
      .get() as { total: number };
    expect(remaining.total).toBe(0);
  });

  it("rejects snapshots for folders and missing snapshots", () => {
    const { binderNodeRepository, snapshotRepository, scene } =
      createRepositories();
    const folder = binderNodeRepository.create({
      projectId: scene.projectId,
      parentId: null,
      kind: "folder",
      title: "Carpeta",
      content: null,
      metadata: {},
    });

    expect(() =>
      snapshotRepository.createManual({ nodeId: folder.id, name: "No" }),
    ).toThrow(ApplicationError);
    expect(() =>
      snapshotRepository.get("00000000-0000-4000-8000-000000000000"),
    ).toThrow(/Snapshot was not found/);
  });
});
