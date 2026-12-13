// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  ThemePreferenceStore,
  applyThemePreference,
} from "./theme-preference.js";

describe("ThemePreferenceStore", () => {
  it("persists the manual choice across reads", () => {
    const storage = new Map<string, string>();
    const adapter = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    };

    new ThemePreferenceStore(adapter).write("dark");

    expect(new ThemePreferenceStore(adapter).read()).toBe("dark");
  });

  it("falls back to the system preference when the stored value is invalid", () => {
    const adapter = { getItem: () => "neon", setItem: () => undefined };

    expect(new ThemePreferenceStore(adapter).read()).toBe("system");
  });

  it("sets data-theme for manual choices and removes it for system", () => {
    const root = document.createElement("html");

    applyThemePreference("dark", root);
    expect(root.dataset.theme).toBe("dark");

    applyThemePreference("system", root);
    expect(root.dataset.theme).toBeUndefined();
  });
});
