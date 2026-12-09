import {
  DOCUMENT_LABEL_COLORS,
  DOCUMENT_STATUSES,
  DocumentLabelColorSchema,
  DocumentMetadataSchema,
  DocumentStatusSchema,
  MAX_DOCUMENT_SYNOPSIS_LENGTH,
  MAX_DOCUMENT_TAGS,
  createEmptyRichTextDocument,
  isEmptyRichTextDocument,
  isFictionNodeKind,
  parseRichTextContent,
  serializeRichTextContent,
  validateFictionFields,
  type BinderNode,
  type DocumentLabelColor,
  type DocumentStatus,
  type RichTextDocument,
} from "@shakespeare/shared";
import {
  readFictionFields,
  type FictionFieldsDraft,
} from "../fiction/fiction-fields.js";

export type NodeMetadata = BinderNode["metadata"];

export interface DocumentMetadataDraft {
  synopsis: string;
  status: DocumentStatus;
  labelColor: DocumentLabelColor | null;
  /** Serialized rich-text contract, or null when the notes are empty. */
  notes: string | null;
  tags: string[];
  /** Kind-specific fields of fiction nodes; empty for other nodes. */
  fields: FictionFieldsDraft;
}

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  draft: "Borrador",
  revision: "Revisión",
  final: "Final",
};

export const DOCUMENT_LABEL_COLOR_LABELS: Record<DocumentLabelColor, string> = {
  red: "Rojo",
  orange: "Naranja",
  yellow: "Amarillo",
  green: "Verde",
  blue: "Azul",
  purple: "Morado",
  gray: "Gris",
};

export const DOCUMENT_STATUS_OPTIONS = DOCUMENT_STATUSES.map((value) => ({
  value,
  label: DOCUMENT_STATUS_LABELS[value],
}));

export const DOCUMENT_LABEL_COLOR_OPTIONS = DOCUMENT_LABEL_COLORS.map(
  (value) => ({ value, label: DOCUMENT_LABEL_COLOR_LABELS[value] }),
);

const EMPTY_DRAFT: DocumentMetadataDraft = {
  synopsis: "",
  status: "draft",
  labelColor: null,
  notes: null,
  tags: [],
  fields: {},
};

function readField<T>(
  parse: (
    value: unknown,
  ) => { success: true; data: T | undefined } | { success: false },
  value: unknown,
  fallback: T,
): T {
  if (value === undefined) {
    return fallback;
  }
  const result = parse(value);
  return result.success && result.data !== undefined ? result.data : fallback;
}

/**
 * Reads the inspector fields one by one. A corrupt field falls back to its
 * default without affecting the others.
 */
export function readDocumentMetadataDraft(
  metadata: NodeMetadata,
  kind?: BinderNode["kind"],
): DocumentMetadataDraft {
  return {
    fields:
      kind !== undefined && isFictionNodeKind(kind)
        ? readFictionFields(kind, metadata)
        : {},
    synopsis: readField(
      (value) => DocumentMetadataSchema.shape.synopsis.safeParse(value),
      metadata.synopsis,
      EMPTY_DRAFT.synopsis,
    ),
    status: readField(
      (value) => DocumentStatusSchema.safeParse(value),
      metadata.status,
      EMPTY_DRAFT.status,
    ),
    labelColor: readField(
      (value) => DocumentLabelColorSchema.nullable().safeParse(value),
      metadata.labelColor,
      EMPTY_DRAFT.labelColor,
    ),
    notes: readField(
      (value) => DocumentMetadataSchema.shape.notes.safeParse(value),
      metadata.notes,
      EMPTY_DRAFT.notes,
    ),
    tags: readField(
      (value) => DocumentMetadataSchema.shape.tags.safeParse(value),
      metadata.tags,
      EMPTY_DRAFT.tags,
    ),
  };
}

export function notesToDocument(notes: string | null): RichTextDocument {
  return notes === null
    ? createEmptyRichTextDocument()
    : parseRichTextContent(notes);
}

export function documentToNotes(document: RichTextDocument): string | null {
  return isEmptyRichTextDocument(document)
    ? null
    : serializeRichTextContent(document);
}

/**
 * Merges the inspector fields into the node's existing metadata. Keys owned by
 * other features are preserved because `updateBinderNode` replaces the whole
 * object.
 */
export function buildDocumentMetadata(
  baseMetadata: NodeMetadata,
  draft: DocumentMetadataDraft,
): NodeMetadata {
  return {
    ...baseMetadata,
    ...draft.fields,
    synopsis: draft.synopsis,
    status: draft.status,
    labelColor: draft.labelColor,
    notes: draft.notes,
    tags: draft.tags,
  };
}

/** Returns a Spanish user-facing message, or null when the draft is valid. */
export function validateDocumentMetadataDraft(
  draft: DocumentMetadataDraft,
  kind?: BinderNode["kind"],
): string | null {
  const metadata = buildDocumentMetadata({}, draft);
  const result = DocumentMetadataSchema.safeParse(metadata);
  if (!result.success) {
    const field = result.error.issues[0]?.path[0];
    if (field === "synopsis") {
      return `La sinopsis no puede superar ${MAX_DOCUMENT_SYNOPSIS_LENGTH} caracteres.`;
    }
    if (field === "tags") {
      return `Hay etiquetas vacías, repetidas o más de ${MAX_DOCUMENT_TAGS} etiquetas.`;
    }
    return "El estado, la etiqueta o las notas no tienen un formato válido.";
  }
  if (
    kind !== undefined &&
    isFictionNodeKind(kind) &&
    !validateFictionFields(kind, metadata).success
  ) {
    return "Algún campo de la ficha no tiene un formato válido.";
  }
  return null;
}
