import { describe, expect, it } from "vitest";
import { createEmptyNovelAssistantAnswers } from "@shakespeare/shared";
import type { NovelAssistantAnswers } from "@shakespeare/shared";
import { ApplicationError } from "./application-error.js";
import {
  NOVEL_PLAN_ROOT_TITLE,
  planNovelStructure,
} from "./novel-structure-planner.js";

function completeAnswers(
  overrides: Partial<NovelAssistantAnswers> = {},
): NovelAssistantAnswers {
  return {
    ...createEmptyNovelAssistantAnswers(),
    premise: "Premisa",
    summary: "Resumen",
    characters: "Ana\nLuis",
    locations: "Madrid",
    themes: "",
    tone: "",
    synopsis: "Sinopsis",
    scenes: "Escena 1\nEscena 2",
    ...overrides,
  };
}

describe("planNovelStructure", () => {
  it("builds the plan folder with documents and scene folders", () => {
    const plan = planNovelStructure(
      completeAnswers({ themes: "Memoria", tone: "Íntimo" }),
    );

    expect(plan.title).toBe(NOVEL_PLAN_ROOT_TITLE);
    expect(plan.children.map((child) => child.title)).toEqual([
      "Premisa",
      "Resumen",
      "Sinopsis",
      "Temas",
      "Tono y punto de vista",
      "Personajes",
      "Lugares",
      "Escenas",
    ]);
    const scenes = plan.children.at(-1);
    expect(scenes?.children.map((child) => child.title)).toEqual([
      "Escena 1",
      "Escena 2",
    ]);
  });

  it("omits optional documents and empty list folders", () => {
    const plan = planNovelStructure(
      completeAnswers({ characters: "", locations: "" }),
    );

    expect(plan.children.map((child) => child.title)).toEqual([
      "Premisa",
      "Resumen",
      "Sinopsis",
      "Escenas",
    ]);
  });

  it("rejects incomplete answers with VALIDATION_ERROR", () => {
    expect(() => planNovelStructure(completeAnswers({ synopsis: "" }))).toThrow(
      ApplicationError,
    );
  });
});
