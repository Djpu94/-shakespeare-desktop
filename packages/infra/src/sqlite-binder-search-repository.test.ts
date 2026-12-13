import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import {
  type CreateBinderNodeInput,
  MAX_BINDER_SEARCH_RESULTS,
  SEARCH_HIGHLIGHT_END,
  SEARCH_HIGHLIGHT_START,
  plainTextToRichTextDocument,
  serializeRichTextContent,
} from "@shakespeare/shared";
import { migrateDatabase } from "./migrate-database.js";
import { SqliteBinderNodeRepository } from "./sqlite-binder-node-repository.js";
import { SqliteBinderSearchRepository } from "./sqlite-binder-search-repository.js";
import { SqliteProjectRepository } from "./sqlite-project-repository.js";

describe("SQLite binder search repository", () => {
  const databases: Database.Database[] = [];

  function createRepositories() {
    const database = new Database(":memory:");
    databases.push(database);
    migrateDatabase(database);
    const projects = new SqliteProjectRepository(database);
    const nodes = new SqliteBinderNodeRepository(database);
    const search = new SqliteBinderSearchRepository(database);
    const project = projects.create({ name: "Novela", mode: "fiction" });
    return { database, projects, nodes, search, project };
  }

  function createScene(
    nodes: SqliteBinderNodeRepository,
    projectId: string,
    title: string,
    body: string,
    metadata: CreateBinderNodeInput["metadata"] = {},
  ) {
    return nodes.create({
      projectId,
      parentId: null,
      kind: "scene",
      title,
      content: serializeRichTextContent(plainTextToRichTextDocument(body)),
      metadata,
    });
  }

  afterEach(() => {
    for (const database of databases.splice(0)) {
      database.close();
    }
  });

  it("finds titles, content, synopses and notes", () => {
    const { nodes, search, project } = createRepositories();
    createScene(
      nodes,
      project.id,
      "Capítulo uno",
      "La lluvia cae sobre Madrid",
    );
    createScene(nodes, project.id, "Escena dos", "Texto neutro", {
      synopsis: "Un viejo marinero recuerda el naufragio",
      notes: serializeRichTextContent(
        plainTextToRichTextDocument("Revisar el alcalde"),
      ),
    });

    const titleHit = search.search({
      projectId: project.id,
      query: "capitulo",
    });
    const bodyHit = search.search({ projectId: project.id, query: "madrid" });
    const synopsisHit = search.search({
      projectId: project.id,
      query: "naufragio",
    });
    const notesHit = search.search({ projectId: project.id, query: "alcalde" });

    expect(titleHit.map((result) => result.title)).toEqual(["Capítulo uno"]);
    expect(bodyHit).toHaveLength(1);
    expect(synopsisHit.map((result) => result.title)).toEqual(["Escena dos"]);
    expect(notesHit.map((result) => result.title)).toEqual(["Escena dos"]);
  });

  it("reindexes on update and removes entries on delete", () => {
    const { nodes, search, project } = createRepositories();
    const scene = createScene(nodes, project.id, "Inicio", "palabraantigua");

    nodes.update({
      nodeId: scene.id,
      content: serializeRichTextContent(
        plainTextToRichTextDocument("palabranueva"),
      ),
    });

    expect(
      search.search({ projectId: project.id, query: "palabraantigua" }),
    ).toEqual([]);
    expect(
      search.search({ projectId: project.id, query: "palabranueva" }),
    ).toHaveLength(1);

    nodes.delete(scene.id);

    expect(
      search.search({ projectId: project.id, query: "palabranueva" }),
    ).toEqual([]);
  });

  it("removes index entries when the project cascades its binder", () => {
    const { database, projects, nodes, search, project } = createRepositories();
    createScene(nodes, project.id, "Cascada", "contenido efímero");

    projects.delete(project.id);

    expect(
      database.prepare("SELECT COUNT(*) AS total FROM binder_search").get(),
    ).toEqual({ total: 0 });
    expect(search.search({ projectId: project.id, query: "efimero" })).toEqual(
      [],
    );
  });

  it("only returns results from the requested project", () => {
    const { projects, nodes, search, project } = createRepositories();
    const other = projects.create({ name: "Otra", mode: "simple" });
    createScene(nodes, project.id, "Propia", "tema compartido");
    createScene(nodes, other.id, "Ajena", "tema compartido");

    const results = search.search({ projectId: project.id, query: "tema" });

    expect(results.map((result) => result.title)).toEqual(["Propia"]);
  });

  it("caps results at the application limit", () => {
    const { nodes, search, project } = createRepositories();
    for (let index = 0; index < MAX_BINDER_SEARCH_RESULTS + 5; index += 1) {
      createScene(nodes, project.id, `Escena ${index}`, "repetido");
    }

    const results = search.search({ projectId: project.id, query: "repetido" });

    expect(results).toHaveLength(MAX_BINDER_SEARCH_RESULTS);
  });

  it("returns no results for empty or punctuation-only queries", () => {
    const { nodes, search, project } = createRepositories();
    createScene(nodes, project.id, "Título", "texto");

    expect(search.search({ projectId: project.id, query: "" })).toEqual([]);
    expect(search.search({ projectId: project.id, query: '  "*() ' })).toEqual(
      [],
    );
  });

  it("treats FTS operators and SQL fragments as plain text", () => {
    const { database, nodes, search, project } = createRepositories();
    createScene(nodes, project.id, "Seguro", "precio: 5 AND NOT nada");

    const hostile = [
      `"; DROP TABLE binder_nodes; --`,
      `NEAR(precio nada) OR title:*`,
      `' OR 1=1 --`,
      `a"b*c`,
    ];

    for (const query of hostile) {
      expect(() =>
        search.search({ projectId: project.id, query }),
      ).not.toThrow();
    }
    expect(
      search
        .search({ projectId: project.id, query: "precio AND" })
        .map((result) => result.title),
    ).toEqual(["Seguro"]);
    expect(
      database.prepare("SELECT COUNT(*) AS total FROM binder_nodes").get(),
    ).toEqual({ total: 1 });
  });

  it("matches prefixes and ignores diacritics", () => {
    const { nodes, search, project } = createRepositories();
    createScene(nodes, project.id, "Tiempo", "La canción de la montaña");

    expect(
      search.search({ projectId: project.id, query: "cancion" }),
    ).toHaveLength(1);
    expect(
      search.search({ projectId: project.id, query: "monta" }),
    ).toHaveLength(1);
  });

  it("wraps matches in highlight markers without exposing stored markers", () => {
    const { nodes, search, project } = createRepositories();
    createScene(
      nodes,
      project.id,
      "Marcas",
      `texto ${SEARCH_HIGHLIGHT_START}falso${SEARCH_HIGHLIGHT_END} buscado`,
    );

    const [result] = search.search({ projectId: project.id, query: "buscado" });

    expect(result?.excerpt).toContain(
      `${SEARCH_HIGHLIGHT_START}buscado${SEARCH_HIGHLIGHT_END}`,
    );
    expect(result?.excerpt).not.toContain(`${SEARCH_HIGHLIGHT_START}falso`);
    expect(result?.excerpt).toContain("falso");
  });

  it("rebuilds the index from existing nodes when the migration runs", () => {
    const { database, nodes, search, project } = createRepositories();
    createScene(nodes, project.id, "Legado", "contenido preexistente");
    database.exec(`
      DROP TRIGGER binder_nodes_search_after_delete;
      DROP TABLE binder_search;
      DELETE FROM schema_migrations WHERE version = 4;
    `);

    migrateDatabase(database);

    expect(
      search.search({ projectId: project.id, query: "preexistente" }),
    ).toHaveLength(1);
  });
});
