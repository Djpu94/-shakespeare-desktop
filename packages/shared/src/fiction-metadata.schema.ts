import { z } from "zod";

export const FICTION_NODE_KINDS = ["character", "location", "plot"] as const;
export type FictionNodeKind = (typeof FICTION_NODE_KINDS)[number];

export const MAX_FICTION_SHORT_TEXT_LENGTH = 120;
export const MAX_FICTION_TEXT_LENGTH = 1000;
export const MAX_FICTION_LINKS = 50;

export const LOCATION_TYPES = ["city", "house", "landscape", "other"] as const;
export const PLOT_BEAT_TYPES = [
  "setup",
  "conflict",
  "twist",
  "climax",
  "resolution",
] as const;
export const PLOT_BEAT_STATUSES = ["idea", "draft", "ready"] as const;

const ShortTextSchema = z
  .string()
  .max(MAX_FICTION_SHORT_TEXT_LENGTH)
  .optional();
const TextSchema = z.string().max(MAX_FICTION_TEXT_LENGTH).optional();
const LinkIdsSchema = z.array(z.uuid()).max(MAX_FICTION_LINKS).optional();

/**
 * Field schemas for each fiction kind. They are stored in `BinderNode.metadata`
 * and are loose so the inspector keys (synopsis, tags, ...) pass through.
 * Enum fields accept `null` to mean "not set".
 */
export const CharacterFieldsSchema = z.looseObject({
  role: ShortTextSchema,
  age: ShortTextSchema,
  appearance: TextSchema,
  goal: TextSchema,
  flaw: TextSchema,
  arc: TextSchema,
});

export const LocationFieldsSchema = z.looseObject({
  locationType: z.enum(LOCATION_TYPES).nullable().optional(),
  era: ShortTextSchema,
  atmosphere: TextSchema,
  importance: TextSchema,
});

export const PlotFieldsSchema = z.looseObject({
  beatType: z.enum(PLOT_BEAT_TYPES).nullable().optional(),
  beatStatus: z.enum(PLOT_BEAT_STATUSES).nullable().optional(),
  consequences: TextSchema,
  characterIds: LinkIdsSchema,
  locationIds: LinkIdsSchema,
});

export const FICTION_FIELD_SCHEMAS = {
  character: CharacterFieldsSchema,
  location: LocationFieldsSchema,
  plot: PlotFieldsSchema,
} as const satisfies Record<FictionNodeKind, z.ZodType>;

export type CharacterFields = z.infer<typeof CharacterFieldsSchema>;
export type LocationFields = z.infer<typeof LocationFieldsSchema>;
export type PlotFields = z.infer<typeof PlotFieldsSchema>;
export type LocationType = (typeof LOCATION_TYPES)[number];
export type PlotBeatType = (typeof PLOT_BEAT_TYPES)[number];
export type PlotBeatStatus = (typeof PLOT_BEAT_STATUSES)[number];

export function isFictionNodeKind(kind: string): kind is FictionNodeKind {
  return (FICTION_NODE_KINDS as readonly string[]).includes(kind);
}

/** Validates the fiction fields of a node against its kind. Other keys are ignored. */
export function validateFictionFields(
  kind: FictionNodeKind,
  metadata: Record<string, unknown>,
) {
  return FICTION_FIELD_SCHEMAS[kind].safeParse(metadata);
}
