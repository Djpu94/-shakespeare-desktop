import type Database from "better-sqlite3";
import {
  DocumentMetadataSchema,
  SEARCH_HIGHLIGHT_END,
  SEARCH_HIGHLIGHT_START,
  parseRichTextContent,
  richTextToPlainText,
} from "@shakespeare/shared";
import type { BinderNode } from "@shakespeare/shared";

export type SearchableBinderNode = Pick<
  BinderNode,
  "id" | "projectId" | "kind" | "title" | "content"
> & { metadata: unknown };

export interface BinderSearchFields {
  title: string;
  synopsis: string;
  notes: string;
  body: string;
}

const HIGHLIGHT_MARKERS = new RegExp(
  `[${SEARCH_HIGHLIGHT_START}${SEARCH_HIGHLIGHT_END}]`,
  "g",
);

/**
 * Derives the indexed text. Rich-text is flattened to plain text, and the
 * highlight markers are removed so they can only come from FTS snippets.
 */
export function toBinderSearchFields(
  node: SearchableBinderNode,
): BinderSearchFields {
  const metadata = DocumentMetadataSchema.parse(node.metadata);

  return {
    title: stripHighlightMarkers(node.title),
    synopsis: stripHighlightMarkers(metadata.synopsis ?? ""),
    notes:
      metadata.notes == null
        ? ""
        : stripHighlightMarkers(
            richTextToPlainText(parseRichTextContent(metadata.notes)),
          ),
    body: stripHighlightMarkers(
      richTextToPlainText(parseRichTextContent(node.content)),
    ),
  };
}

/**
 * Replaces the index row of one node. Must run inside the same transaction as
 * the write that changed the node, so the index never diverges from the data.
 */
export function replaceBinderSearchEntry(
  database: Database.Database,
  node: SearchableBinderNode,
): void {
  const fields = toBinderSearchFields(node);

  database.prepare("DELETE FROM binder_search WHERE node_id = ?").run(node.id);
  database
    .prepare(
      `INSERT INTO binder_search (node_id, project_id, kind, title, synopsis, notes, body)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      node.id,
      node.projectId,
      node.kind,
      fields.title,
      fields.synopsis,
      fields.notes,
      fields.body,
    );
}

function stripHighlightMarkers(text: string): string {
  return text.replace(HIGHLIGHT_MARKERS, "");
}
