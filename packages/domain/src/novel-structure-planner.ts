import {
  getNovelAssistantListItems,
  validateNovelAssistantAnswers,
} from "@shakespeare/shared";
import type {
  NovelAssistantAnswers,
  NovelStructureNode,
} from "@shakespeare/shared";
import { ApplicationError } from "./application-error.js";

export const NOVEL_PLAN_ROOT_TITLE = "Plan de novela";

function folder(
  title: string,
  children: NovelStructureNode[],
): NovelStructureNode {
  return { kind: "folder", title, content: null, children };
}

function document(title: string, content: string): NovelStructureNode {
  return { kind: "document", title, content, children: [] };
}

function listNodes(
  kind: "character" | "location" | "scene",
  text: string,
): NovelStructureNode[] {
  return getNovelAssistantListItems(text).map((title) => ({
    kind,
    title,
    content: null,
    children: [],
  }));
}

/**
 * Plans the binder tree for a novel from the assistant answers. Pure: it does
 * not touch storage. Throws `VALIDATION_ERROR` when the answers are incomplete.
 */
export function planNovelStructure(
  answers: NovelAssistantAnswers,
): NovelStructureNode {
  const issues = validateNovelAssistantAnswers(answers);
  if (issues.length > 0) {
    throw new ApplicationError(
      "VALIDATION_ERROR",
      "El plan de novela tiene campos incompletos o no válidos.",
    );
  }

  const documents: NovelStructureNode[] = [
    document("Premisa", answers.premise.trim()),
    document("Resumen", answers.summary.trim()),
    document("Sinopsis", answers.synopsis.trim()),
  ];
  if (answers.themes.trim() !== "") {
    documents.push(document("Temas", answers.themes.trim()));
  }
  if (answers.tone.trim() !== "") {
    documents.push(document("Tono y punto de vista", answers.tone.trim()));
  }

  const folders: NovelStructureNode[] = [];
  const characters = listNodes("character", answers.characters);
  if (characters.length > 0) {
    folders.push(folder("Personajes", characters));
  }
  const locations = listNodes("location", answers.locations);
  if (locations.length > 0) {
    folders.push(folder("Lugares", locations));
  }
  folders.push(folder("Escenas", listNodes("scene", answers.scenes)));

  return folder(NOVEL_PLAN_ROOT_TITLE, [...documents, ...folders]);
}
