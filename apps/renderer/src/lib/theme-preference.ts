export const THEME_PREFERENCES = ["system", "light", "dark"] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

const STORAGE_KEY = "shakespeare.theme";

export function isThemePreference(value: unknown): value is ThemePreference {
  return (
    typeof value === "string" &&
    (THEME_PREFERENCES as readonly string[]).includes(value)
  );
}

/**
 * Persists the manual theme choice. Invalid stored values fall back to the
 * system preference so a corrupted entry never blocks the UI.
 */
export class ThemePreferenceStore {
  constructor(private readonly storage: Pick<Storage, "getItem" | "setItem">) {}

  read(): ThemePreference {
    const raw = this.storage.getItem(STORAGE_KEY);
    return isThemePreference(raw) ? raw : "system";
  }

  write(preference: ThemePreference): void {
    this.storage.setItem(STORAGE_KEY, preference);
  }
}

/** Sets `data-theme` only for manual choices; "system" defers to CSS media queries. */
export function applyThemePreference(
  preference: ThemePreference,
  root: HTMLElement,
): void {
  if (preference === "system") {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = preference;
  }
}
