import {
  AlignmentType,
  Document,
  HeadingLevel,
  LevelFormat,
  PageBreak,
  Packer,
  Paragraph,
  TextRun,
  type ParagraphChild,
} from "docx";
import type {
  DocxBlock,
  DocxDocumentModel,
  DocxRun,
  ManuscriptHeadingLevel,
} from "@shakespeare/domain";

const BULLET_REFERENCE = "shakespeare-bullets";
const ORDERED_REFERENCE = "shakespeare-ordered";
const CODE_FONT = "Courier New";
const HEADING_LEVELS: Record<
  ManuscriptHeadingLevel,
  (typeof HeadingLevel)[keyof typeof HeadingLevel]
> = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4,
  5: HeadingLevel.HEADING_5,
  6: HeadingLevel.HEADING_6,
};

/** Builds a DOCX file from the neutral model produced by the domain layer. */
export async function createDocxBuffer(
  model: DocxDocumentModel,
): Promise<Buffer> {
  const children: Paragraph[] = [];
  let listInstance = 0;

  for (const block of model.blocks) {
    children.push(...blockToParagraphs(block, () => ++listInstance));
  }

  const document = new Document({
    creator: model.author,
    title: model.title,
    numbering: {
      config: [
        {
          reference: BULLET_REFERENCE,
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: "•",
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 720, hanging: 360 } } },
            },
          ],
        },
        {
          reference: ORDERED_REFERENCE,
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 720, hanging: 360 } } },
            },
          ],
        },
      ],
    },
    sections: [{ properties: {}, children }],
  });

  return Packer.toBuffer(document);
}

function blockToParagraphs(
  block: DocxBlock,
  nextListInstance: () => number,
): Paragraph[] {
  switch (block.type) {
    case "title":
      return [
        new Paragraph({
          heading: HeadingLevel.TITLE,
          children: [new TextRun(block.text)],
        }),
      ];
    case "heading":
      return [
        new Paragraph({
          heading: HEADING_LEVELS[block.level],
          children: runsToChildren(block.runs),
        }),
      ];
    case "paragraph":
      return [new Paragraph({ children: runsToChildren(block.runs) })];
    case "quote":
      return [
        new Paragraph({
          indent: { left: 720, right: 720 },
          children: runsToChildren(block.runs),
        }),
      ];
    case "list": {
      const instance = block.ordered ? nextListInstance() : 1;
      return block.items.map(
        (runs) =>
          new Paragraph({
            numbering: {
              reference: block.ordered ? ORDERED_REFERENCE : BULLET_REFERENCE,
              level: 0,
              instance,
            },
            children: runsToChildren(runs),
          }),
      );
    }
    case "code": {
      const lines = block.text.split("\n");
      return [
        new Paragraph({
          children: lines.map(
            (line, index) =>
              new TextRun({
                text: line,
                font: CODE_FONT,
                break: index > 0 ? 1 : 0,
              }),
          ),
        }),
      ];
    }
    case "pageBreak":
      return [new Paragraph({ children: [new PageBreak()] })];
  }
}

function runsToChildren(runs: readonly DocxRun[]): ParagraphChild[] {
  return runs.map((run) => {
    if (run.lineBreak) {
      return new TextRun({ text: "", break: 1 });
    }
    return new TextRun({
      text: run.text,
      bold: run.bold,
      italics: run.italics,
      ...(run.underline ? { underline: {} } : {}),
      ...(run.code ? { font: CODE_FONT } : {}),
    });
  });
}
