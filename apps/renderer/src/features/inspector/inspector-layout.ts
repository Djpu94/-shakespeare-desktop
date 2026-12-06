export const INSPECTOR_MIN_WIDTH = 260;
export const INSPECTOR_MAX_WIDTH = 480;
export const INSPECTOR_DEFAULT_WIDTH = 320;
export const INSPECTOR_NARROW_QUERY = "(max-width: 900px)";

const WIDTH_STEP = 16;
const WIDTH_LARGE_STEP = 64;

export const INSPECTOR_TAB_IDS = [
  "synopsis",
  "metadata",
  "notes",
  "snapshots",
] as const;
export type InspectorTabId = (typeof INSPECTOR_TAB_IDS)[number];

/** Snapshots stays disabled until Prompt 6 connects its service. */
export const ENABLED_INSPECTOR_TAB_IDS: readonly InspectorTabId[] = [
  "synopsis",
  "metadata",
  "notes",
];

export function clampInspectorWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return INSPECTOR_DEFAULT_WIDTH;
  }
  return Math.min(
    INSPECTOR_MAX_WIDTH,
    Math.max(INSPECTOR_MIN_WIDTH, Math.round(width)),
  );
}

/**
 * The inspector sits on the right edge, so ArrowLeft widens it. Returns null
 * for keys that the resize handle does not handle.
 */
export function resizeInspectorWidthByKey(
  currentWidth: number,
  key: string,
  shiftKey: boolean,
): number | null {
  const step = shiftKey ? WIDTH_LARGE_STEP : WIDTH_STEP;
  switch (key) {
    case "ArrowLeft":
      return clampInspectorWidth(currentWidth + step);
    case "ArrowRight":
      return clampInspectorWidth(currentWidth - step);
    case "Home":
      return INSPECTOR_MIN_WIDTH;
    case "End":
      return INSPECTOR_MAX_WIDTH;
    default:
      return null;
  }
}

/** Moves between enabled tabs with arrows (wrapping) and Home/End. */
export function getNextInspectorTab(
  current: InspectorTabId,
  key: string,
  enabledTabs: readonly InspectorTabId[] = ENABLED_INSPECTOR_TAB_IDS,
): InspectorTabId | null {
  const index = enabledTabs.indexOf(current);
  if (index === -1) {
    return enabledTabs[0] ?? null;
  }
  switch (key) {
    case "ArrowRight":
      return enabledTabs[(index + 1) % enabledTabs.length] ?? null;
    case "ArrowLeft":
      return (
        enabledTabs[(index - 1 + enabledTabs.length) % enabledTabs.length] ??
        null
      );
    case "Home":
      return enabledTabs[0] ?? null;
    case "End":
      return enabledTabs[enabledTabs.length - 1] ?? null;
    default:
      return null;
  }
}
