import {
  SEARCH_HIGHLIGHT_END,
  SEARCH_HIGHLIGHT_START,
} from "@shakespeare/shared";

export interface ExcerptSegment {
  text: string;
  highlighted: boolean;
}

export function splitSearchExcerpt(excerpt: string): ExcerptSegment[] {
  const segments: ExcerptSegment[] = [];
  let highlighted = false;
  let buffer = "";

  for (const character of excerpt) {
    if (
      character === SEARCH_HIGHLIGHT_START ||
      character === SEARCH_HIGHLIGHT_END
    ) {
      if (buffer !== "") {
        segments.push({ text: buffer, highlighted });
        buffer = "";
      }
      highlighted = character === SEARCH_HIGHLIGHT_START;
      continue;
    }
    buffer += character;
  }

  if (buffer !== "") {
    segments.push({ text: buffer, highlighted });
  }

  return segments;
}
