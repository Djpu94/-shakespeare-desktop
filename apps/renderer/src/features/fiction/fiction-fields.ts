import {
  CharacterFieldsSchema,
  LocationFieldsSchema,
  PlotFieldsSchema,
  type FictionNodeKind,
  type LocationType,
  type PlotBeatStatus,
  type PlotBeatType,
} from "@shakespeare/shared";

export interface CharacterFieldsDraft {
  role: string;
  age: string;
  appearance: string;
  goal: string;
  flaw: string;
  arc: string;
}

export interface LocationFieldsDraft {
  locationType: LocationType | null;
  era: string;
  atmosphere: string;
  importance: string;
}

export interface PlotFieldsDraft {
  beatType: PlotBeatType | null;
  beatStatus: PlotBeatStatus | null;
  consequences: string;
  characterIds: string[];
  locationIds: string[];
}

/** Fiction values held by the inspector draft. Empty for non-fiction nodes. */
export type FictionFieldsDraft = Partial<
  CharacterFieldsDraft & LocationFieldsDraft & PlotFieldsDraft
>;

interface FieldParser<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

type MetadataSource = Readonly<Record<string, unknown>>;

/**
 * Reads one field. A corrupt value falls back to its default without
 * affecting the other fields of the same node.
 */
function readField<T>(
  parser: FieldParser<T | undefined>,
  value: unknown,
  fallback: T,
): T {
  if (value === undefined) {
    return fallback;
  }
  const result = parser.safeParse(value);
  return result.success && result.data !== undefined ? result.data : fallback;
}

export function readCharacterFields(
  source: MetadataSource,
): CharacterFieldsDraft {
  return {
    role: readField(CharacterFieldsSchema.shape.role, source.role, ""),
    age: readField(CharacterFieldsSchema.shape.age, source.age, ""),
    appearance: readField(
      CharacterFieldsSchema.shape.appearance,
      source.appearance,
      "",
    ),
    goal: readField(CharacterFieldsSchema.shape.goal, source.goal, ""),
    flaw: readField(CharacterFieldsSchema.shape.flaw, source.flaw, ""),
    arc: readField(CharacterFieldsSchema.shape.arc, source.arc, ""),
  };
}

export function readLocationFields(
  source: MetadataSource,
): LocationFieldsDraft {
  return {
    locationType: readField(
      LocationFieldsSchema.shape.locationType,
      source.locationType,
      null,
    ),
    era: readField(LocationFieldsSchema.shape.era, source.era, ""),
    atmosphere: readField(
      LocationFieldsSchema.shape.atmosphere,
      source.atmosphere,
      "",
    ),
    importance: readField(
      LocationFieldsSchema.shape.importance,
      source.importance,
      "",
    ),
  };
}

export function readPlotFields(source: MetadataSource): PlotFieldsDraft {
  return {
    beatType: readField(PlotFieldsSchema.shape.beatType, source.beatType, null),
    beatStatus: readField(
      PlotFieldsSchema.shape.beatStatus,
      source.beatStatus,
      null,
    ),
    consequences: readField(
      PlotFieldsSchema.shape.consequences,
      source.consequences,
      "",
    ),
    characterIds: readField(
      PlotFieldsSchema.shape.characterIds,
      source.characterIds,
      [],
    ),
    locationIds: readField(
      PlotFieldsSchema.shape.locationIds,
      source.locationIds,
      [],
    ),
  };
}

export function readFictionFields(
  kind: FictionNodeKind,
  source: MetadataSource,
): FictionFieldsDraft {
  switch (kind) {
    case "character":
      return readCharacterFields(source);
    case "location":
      return readLocationFields(source);
    case "plot":
      return readPlotFields(source);
  }
}

export const LOCATION_TYPE_LABELS: Record<LocationType, string> = {
  city: "Ciudad",
  house: "Casa",
  landscape: "Paisaje",
  other: "Otro",
};

export const PLOT_BEAT_TYPE_LABELS: Record<PlotBeatType, string> = {
  setup: "Planteamiento",
  conflict: "Conflicto",
  twist: "Giro",
  climax: "Clímax",
  resolution: "Desenlace",
};

export const PLOT_BEAT_STATUS_LABELS: Record<PlotBeatStatus, string> = {
  idea: "Idea",
  draft: "Borrador",
  ready: "Listo",
};
