import type {
  NovelAssistantAnswers,
  NovelAssistantProgress,
  NovelStructureGenerationResult,
  NovelStructureNode,
} from "@shakespeare/shared";

export interface GenerateNovelStructureInput {
  projectId: string;
  answers: NovelAssistantAnswers;
  structure: NovelStructureNode;
}

export interface NovelAssistantRepository {
  /** Returns saved progress, or the initial state when the project has none. */
  get(projectId: string): NovelAssistantProgress;
  save(input: {
    projectId: string;
    currentStep: number;
    answers: NovelAssistantAnswers;
  }): NovelAssistantProgress;
  /** Persists the answers and creates every node of `structure` atomically. */
  generateStructure(
    input: GenerateNovelStructureInput,
  ): NovelStructureGenerationResult;
}
