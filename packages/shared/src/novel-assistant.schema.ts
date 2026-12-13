import { z } from "zod";
import {
  BinderNodeIdSchema,
  BinderNodeKindSchema,
} from "./binder-node.schema.js";
import { ProjectIdSchema } from "./project.schema.js";

export const NOVEL_ASSISTANT_ANSWER_MAX_LENGTHS = {
  premise: 1000,
  summary: 4000,
  characters: 4000,
  locations: 4000,
  themes: 2000,
  tone: 2000,
  synopsis: 8000,
  scenes: 8000,
} as const;

export const MAX_NOVEL_ASSISTANT_LIST_ITEMS = 100;
export const MAX_NOVEL_ASSISTANT_LIST_ITEM_LENGTH = 200;

export type NovelAssistantAnswerKey =
  keyof typeof NOVEL_ASSISTANT_ANSWER_MAX_LENGTHS;

export interface NovelAssistantStepDefinition {
  readonly id: NovelAssistantAnswerKey | "preview";
  readonly title: string;
  readonly explanation: string;
  readonly required: boolean;
  readonly list: boolean;
}

export const NOVEL_ASSISTANT_STEPS = [
  {
    id: "premise",
    title: "Premisa",
    explanation:
      "Describe en una o dos frases el conflicto central y qué está en juego. Es el punto de partida del resto del plan.",
    required: true,
    list: false,
  },
  {
    id: "summary",
    title: "Resumen",
    explanation:
      "Cuenta la historia completa en un párrafo, de principio a fin, incluido el desenlace.",
    required: true,
    list: false,
  },
  {
    id: "characters",
    title: "Personajes",
    explanation:
      "Escribe un personaje por línea (nombre, rol y motivación). Cada línea crea una ficha en la carpeta Personajes.",
    required: false,
    list: true,
  },
  {
    id: "locations",
    title: "Lugares",
    explanation:
      "Escribe un lugar por línea. Cada línea crea una ficha en la carpeta Lugares.",
    required: false,
    list: true,
  },
  {
    id: "themes",
    title: "Temas",
    explanation: "Ideas o preguntas que recorre la novela.",
    required: false,
    list: false,
  },
  {
    id: "tone",
    title: "Tono y punto de vista",
    explanation: "Persona gramatical, voz narrativa y tono general.",
    required: false,
    list: false,
  },
  {
    id: "synopsis",
    title: "Sinopsis",
    explanation:
      "Versión en prosa de la historia con sus giros principales. Se guardará como documento.",
    required: true,
    list: false,
  },
  {
    id: "scenes",
    title: "Esquema de escenas",
    explanation:
      "Escribe una escena por línea, en orden. Cada línea crea una escena en la carpeta Escenas.",
    required: true,
    list: true,
  },
  {
    id: "preview",
    title: "Vista previa",
    explanation:
      "Revisa la estructura que se creará. Nada se guarda hasta que confirmes; cancelar no deja nodos.",
    required: false,
    list: false,
  },
] as const satisfies readonly NovelAssistantStepDefinition[];

export const NOVEL_ASSISTANT_STEP_COUNT = NOVEL_ASSISTANT_STEPS.length;

const answerField = (key: NovelAssistantAnswerKey) =>
  z.string().max(NOVEL_ASSISTANT_ANSWER_MAX_LENGTHS[key]).default("");

export const NovelAssistantAnswersSchema = z
  .object({
    premise: answerField("premise"),
    summary: answerField("summary"),
    characters: answerField("characters"),
    locations: answerField("locations"),
    themes: answerField("themes"),
    tone: answerField("tone"),
    synopsis: answerField("synopsis"),
    scenes: answerField("scenes"),
  })
  .strict();

export const NovelAssistantStepNumberSchema = z
  .number()
  .int()
  .min(1)
  .max(NOVEL_ASSISTANT_STEP_COUNT);

export const NovelAssistantProgressSchema = z
  .object({
    projectId: ProjectIdSchema,
    currentStep: NovelAssistantStepNumberSchema,
    answers: NovelAssistantAnswersSchema,
    generatedAt: z.iso.datetime().nullable(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

export const GetNovelAssistantRequestSchema = z
  .object({ projectId: ProjectIdSchema })
  .strict();

export const SaveNovelAssistantRequestSchema = z
  .object({
    projectId: ProjectIdSchema,
    currentStep: NovelAssistantStepNumberSchema,
    answers: NovelAssistantAnswersSchema,
  })
  .strict();

export const PreviewNovelStructureRequestSchema = z
  .object({ answers: NovelAssistantAnswersSchema })
  .strict();

export const GenerateNovelStructureRequestSchema = z
  .object({
    projectId: ProjectIdSchema,
    answers: NovelAssistantAnswersSchema,
  })
  .strict();

export const NovelStructureGenerationResultSchema = z
  .object({
    rootNodeId: BinderNodeIdSchema,
    nodeCount: z.number().int().positive(),
  })
  .strict();

export interface NovelStructureNode {
  kind: z.infer<typeof BinderNodeKindSchema>;
  title: string;
  content: string | null;
  children: NovelStructureNode[];
}

export const NovelStructureNodeSchema: z.ZodType<NovelStructureNode> = z.lazy(
  () =>
    z
      .object({
        kind: BinderNodeKindSchema,
        title: z.string().trim().min(1).max(200),
        content: z.string().nullable(),
        children: z.array(NovelStructureNodeSchema),
      })
      .strict(),
);

export type NovelAssistantAnswers = z.infer<typeof NovelAssistantAnswersSchema>;
export type NovelAssistantProgress = z.infer<
  typeof NovelAssistantProgressSchema
>;
export type NovelStructureGenerationResult = z.infer<
  typeof NovelStructureGenerationResultSchema
>;

export interface NovelAssistantValidationIssue {
  stepId: NovelAssistantAnswerKey;
  message: string;
}

export function createEmptyNovelAssistantAnswers(): NovelAssistantAnswers {
  return NovelAssistantAnswersSchema.parse({});
}

export function getNovelAssistantStepValue(
  answers: NovelAssistantAnswers,
  stepId: NovelAssistantAnswerKey,
): string {
  return answers[stepId];
}

export function getNovelAssistantListItems(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function validateNovelAssistantAnswers(
  answers: NovelAssistantAnswers,
): NovelAssistantValidationIssue[] {
  const issues: NovelAssistantValidationIssue[] = [];

  for (const step of NOVEL_ASSISTANT_STEPS) {
    if (step.id === "preview") {
      continue;
    }
    const stepId = step.id;
    const value = getNovelAssistantStepValue(answers, stepId);
    const items = getNovelAssistantListItems(value);

    if (step.required && items.length === 0) {
      issues.push({ stepId, message: "Este campo es obligatorio." });
    }
    if (step.list) {
      if (items.length > MAX_NOVEL_ASSISTANT_LIST_ITEMS) {
        issues.push({
          stepId,
          message: `Máximo ${MAX_NOVEL_ASSISTANT_LIST_ITEMS} líneas.`,
        });
      }
      if (
        items.some((item) => item.length > MAX_NOVEL_ASSISTANT_LIST_ITEM_LENGTH)
      ) {
        issues.push({
          stepId,
          message: `Cada línea admite ${MAX_NOVEL_ASSISTANT_LIST_ITEM_LENGTH} caracteres como máximo.`,
        });
      }
    }
  }

  return issues;
}

export function getNovelAssistantStepPlainText(
  answers: NovelAssistantAnswers,
  stepId: NovelAssistantAnswerKey,
): string {
  const value = getNovelAssistantStepValue(answers, stepId);
  const isList = NOVEL_ASSISTANT_STEPS.some(
    (step) => step.id === stepId && step.list,
  );
  return isList ? getNovelAssistantListItems(value).join("\n") : value.trim();
}

export function buildNovelAssistantMarkdown(
  answers: NovelAssistantAnswers,
): string {
  const sections = NOVEL_ASSISTANT_STEPS.filter(
    (step) => step.id !== "preview",
  ).flatMap((step) => {
    const stepId = step.id as NovelAssistantAnswerKey;
    const text = getNovelAssistantStepPlainText(answers, stepId);
    if (text === "") {
      return [];
    }
    const body = step.list
      ? getNovelAssistantListItems(text)
          .map((item) => `- ${item}`)
          .join("\n")
      : text;
    return [`## ${step.title}\n\n${body}`];
  });

  return ["# Asistente de novela", ...sections].join("\n\n") + "\n";
}
