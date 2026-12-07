import type Database from "better-sqlite3";
import {
  NOVEL_ASSISTANT_STEP_COUNT,
  NovelAssistantAnswersSchema,
  NovelAssistantProgressSchema,
  plainTextToRichTextDocument,
  serializeRichTextContent,
} from "@shakespeare/shared";
import type {
  NovelAssistantAnswers,
  NovelAssistantProgress,
  NovelStructureGenerationResult,
  NovelStructureNode,
} from "@shakespeare/shared";
import type {
  BinderNodeRepository,
  GenerateNovelStructureInput,
  NovelAssistantRepository,
} from "@shakespeare/domain";
import { ApplicationError } from "@shakespeare/domain";

interface NovelAssistantProgressRow {
  project_id: string;
  current_step: number;
  answers: string;
  generated_at: string | null;
  updated_at: string;
}

function mapProgress(row: NovelAssistantProgressRow): NovelAssistantProgress {
  return NovelAssistantProgressSchema.parse({
    projectId: row.project_id,
    currentStep: row.current_step,
    answers: NovelAssistantAnswersSchema.parse(JSON.parse(row.answers)),
    generatedAt: row.generated_at,
    updatedAt: row.updated_at,
  });
}

export class SqliteNovelAssistantRepository implements NovelAssistantRepository {
  constructor(
    private readonly database: Database.Database,
    private readonly binderNodeRepository: BinderNodeRepository,
  ) {}

  get(projectId: string): NovelAssistantProgress {
    this.ensureProjectExists(projectId);
    const row = this.findRow(projectId);

    if (row === undefined) {
      return NovelAssistantProgressSchema.parse({
        projectId,
        currentStep: 1,
        answers: NovelAssistantAnswersSchema.parse({}),
        generatedAt: null,
        updatedAt: new Date().toISOString(),
      });
    }
    return mapProgress(row);
  }

  save(input: {
    projectId: string;
    currentStep: number;
    answers: NovelAssistantAnswers;
  }): NovelAssistantProgress {
    this.ensureProjectExists(input.projectId);
    this.database
      .prepare(
        `INSERT INTO novel_assistant_progress
           (project_id, current_step, answers, generated_at, updated_at)
         VALUES (@projectId, @currentStep, @answers, NULL, @updatedAt)
         ON CONFLICT (project_id) DO UPDATE SET
           current_step = excluded.current_step,
           answers = excluded.answers,
           updated_at = excluded.updated_at`,
      )
      .run({
        projectId: input.projectId,
        currentStep: input.currentStep,
        answers: JSON.stringify(
          NovelAssistantAnswersSchema.parse(input.answers),
        ),
        updatedAt: new Date().toISOString(),
      });

    return this.get(input.projectId);
  }

  generateStructure(
    input: GenerateNovelStructureInput,
  ): NovelStructureGenerationResult {
    return this.database
      .transaction(() => {
        this.ensureProjectExists(input.projectId);
        const existing = this.findRow(input.projectId);
        if (existing?.generated_at != null) {
          throw new ApplicationError(
            "CONFLICT",
            "El plan de novela ya se generó para este proyecto.",
          );
        }

        const timestamp = new Date().toISOString();
        this.database
          .prepare(
            `INSERT INTO novel_assistant_progress
               (project_id, current_step, answers, generated_at, updated_at)
             VALUES (@projectId, @currentStep, @answers, @generatedAt, @updatedAt)
             ON CONFLICT (project_id) DO UPDATE SET
               answers = excluded.answers,
               generated_at = excluded.generated_at,
               updated_at = excluded.updated_at`,
          )
          .run({
            projectId: input.projectId,
            currentStep: NOVEL_ASSISTANT_STEP_COUNT,
            answers: JSON.stringify(
              NovelAssistantAnswersSchema.parse(input.answers),
            ),
            generatedAt: timestamp,
            updatedAt: timestamp,
          });

        const root = this.createStructureNode(
          input.projectId,
          null,
          input.structure,
        );
        return { rootNodeId: root.nodeId, nodeCount: root.nodeCount };
      })
      .immediate();
  }

  private createStructureNode(
    projectId: string,
    parentId: string | null,
    node: NovelStructureNode,
  ): { nodeId: string; nodeCount: number } {
    const created = this.binderNodeRepository.create({
      projectId,
      parentId,
      kind: node.kind,
      title: node.title,
      content:
        node.content === null
          ? null
          : serializeRichTextContent(plainTextToRichTextDocument(node.content)),
      metadata: {},
    });

    let nodeCount = 1;
    for (const child of node.children) {
      nodeCount += this.createStructureNode(
        projectId,
        created.id,
        child,
      ).nodeCount;
    }
    return { nodeId: created.id, nodeCount };
  }

  private findRow(projectId: string): NovelAssistantProgressRow | undefined {
    return this.database
      .prepare(
        `SELECT project_id, current_step, answers, generated_at, updated_at
         FROM novel_assistant_progress WHERE project_id = ?`,
      )
      .get(projectId) as NovelAssistantProgressRow | undefined;
  }

  private ensureProjectExists(projectId: string): void {
    const row = this.database
      .prepare("SELECT 1 FROM projects WHERE id = ?")
      .get(projectId);
    if (row === undefined) {
      throw new ApplicationError("NOT_FOUND", "Project was not found.");
    }
  }
}
