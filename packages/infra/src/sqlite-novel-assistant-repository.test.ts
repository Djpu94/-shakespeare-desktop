import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { createEmptyNovelAssistantAnswers } from "@shakespeare/shared";
import type { NovelStructureNode } from "@shakespeare/shared";
import { ApplicationError } from "@shakespeare/domain";
import type { BinderNodeRepository } from "@shakespeare/domain";
import { migrateDatabase } from "./migrate-database.js";
import { SqliteBinderNodeRepository } from "./sqlite-binder-node-repository.js";
import { SqliteNovelAssistantRepository } from "./sqlite-novel-assistant-repository.js";
import { SqliteProjectRepository } from "./sqlite-project-repository.js";

const structure: NovelStructureNode = {
  kind: "folder",
  title: "Plan de novela",
  content: null,
  children: [
    { kind: "document", title: "Premisa", content: "Texto", children: [] },
    {
      kind: "folder",
      title: "Escenas",
      content: null,
      children: [
        { kind: "scene", title: "Escena 1", content: null, children: [] },
      ],
    },
  ],
};

describe("SQLite novel assistant repository", () => {
  const databases: Database.Database[] = [];

  function createRepositories(binderNodes?: BinderNodeRepository) {
    const database = new Database(":memory:");
    databases.push(database);
    migrateDatabase(database);
    const projects = new SqliteProjectRepository(database);
    const nodes = new SqliteBinderNodeRepository(database);
    const assistant = new SqliteNovelAssistantRepository(
      database,
      binderNodes ?? nodes,
    );
    const project = projects.create({ name: "Novela", mode: "fiction" });
    return { database, assistant, project };
  }

  function countNodes(database: Database.Database): number {
    return (
      database.prepare("SELECT COUNT(*) AS total FROM binder_nodes").get() as {
        total: number;
      }
    ).total;
  }

  afterEach(() => {
    for (const database of databases.splice(0)) {
      database.close();
    }
  });

  it("saves progress and resumes it on reopen", () => {
    const { assistant, project } = createRepositories();
    const answers = { ...createEmptyNovelAssistantAnswers(), premise: "Idea" };

    assistant.save({ projectId: project.id, currentStep: 4, answers });
    const resumed = assistant.get(project.id);

    expect(resumed.currentStep).toBe(4);
    expect(resumed.answers.premise).toBe("Idea");
    expect(resumed.generatedAt).toBeNull();
  });

  it("returns default progress for a project without saved answers", () => {
    const { assistant, project } = createRepositories();

    expect(assistant.get(project.id)).toMatchObject({
      currentStep: 1,
      generatedAt: null,
    });
  });

  it("throws NOT_FOUND for an unknown project", () => {
    const { assistant } = createRepositories();

    expect(() => assistant.get("00000000-0000-4000-8000-000000000000")).toThrow(
      ApplicationError,
    );
  });

  it("creates the whole structure once and rejects a second generation", () => {
    const { database, assistant, project } = createRepositories();

    const result = assistant.generateStructure({
      projectId: project.id,
      answers: createEmptyNovelAssistantAnswers(),
      structure,
    });

    expect(result.nodeCount).toBe(4);
    expect(countNodes(database)).toBe(4);
    expect(assistant.get(project.id).generatedAt).not.toBeNull();
    expect(() =>
      assistant.generateStructure({
        projectId: project.id,
        answers: createEmptyNovelAssistantAnswers(),
        structure,
      }),
    ).toThrow(ApplicationError);
    expect(countNodes(database)).toBe(4);
  });

  it("rolls back every node and the generated marker when a create fails", () => {
    const { database, project } = createRepositories();
    const nodes = new SqliteBinderNodeRepository(database);
    let calls = 0;
    const failingNodes: BinderNodeRepository = {
      ...nodes,
      create(input) {
        calls += 1;
        if (calls === 3) {
          throw new Error("disk full");
        }
        return nodes.create(input);
      },
    } as BinderNodeRepository;
    const assistant = new SqliteNovelAssistantRepository(
      database,
      failingNodes,
    );

    expect(() =>
      assistant.generateStructure({
        projectId: project.id,
        answers: createEmptyNovelAssistantAnswers(),
        structure,
      }),
    ).toThrow("disk full");

    expect(countNodes(database)).toBe(0);
    expect(assistant.get(project.id).generatedAt).toBeNull();
  });
});
