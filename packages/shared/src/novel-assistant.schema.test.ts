import { describe, expect, it } from "vitest";
import {
  MAX_NOVEL_ASSISTANT_LIST_ITEM_LENGTH,
  MAX_NOVEL_ASSISTANT_LIST_ITEMS,
  buildNovelAssistantMarkdown,
  createEmptyNovelAssistantAnswers,
  validateNovelAssistantAnswers,
} from "./novel-assistant.schema.js";
import type { NovelAssistantAnswers } from "./novel-assistant.schema.js";

function completeAnswers(
  overrides: Partial<NovelAssistantAnswers> = {},
): NovelAssistantAnswers {
  return {
    ...createEmptyNovelAssistantAnswers(),
    premise: "Una cartógrafa descubre un mapa que cambia.",
    summary: "Resumen breve de la novela.",
    characters: "Ana\nLuis",
    locations: "Madrid",
    themes: "",
    tone: "",
    synopsis: "Sinopsis completa.",
    scenes: "Escena inicial\nEscena final",
    ...overrides,
  };
}

describe("novel assistant validation", () => {
  it("accepts complete answers", () => {
    expect(validateNovelAssistantAnswers(completeAnswers())).toEqual([]);
  });

  it("reports missing required fields by step", () => {
    const issues = validateNovelAssistantAnswers(
      completeAnswers({ premise: "   " }),
    );

    expect(issues).toEqual([expect.objectContaining({ stepId: "premise" })]);
  });

  it("limits the number of list items and their length", () => {
    const tooMany = Array.from(
      { length: MAX_NOVEL_ASSISTANT_LIST_ITEMS + 1 },
      (_, index) => `Personaje ${index}`,
    ).join("\n");
    const tooLong = "x".repeat(MAX_NOVEL_ASSISTANT_LIST_ITEM_LENGTH + 1);

    const issues = validateNovelAssistantAnswers(
      completeAnswers({ characters: tooMany, scenes: tooLong }),
    );

    expect(issues.map((issue) => issue.stepId)).toEqual([
      "characters",
      "scenes",
    ]);
  });
});

describe("buildNovelAssistantMarkdown", () => {
  it("exports non-empty steps as sections and list items as bullets", () => {
    const markdown = buildNovelAssistantMarkdown(completeAnswers());

    expect(markdown).toContain("# Asistente de novela");
    expect(markdown).toContain("- Ana\n- Luis");
    expect(markdown).not.toContain("## Temas");
  });
});
