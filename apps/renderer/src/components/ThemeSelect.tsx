import {
  THEME_PREFERENCES,
  isThemePreference,
  type ThemePreference,
} from "../lib/theme-preference.js";

const THEME_LABELS: Record<ThemePreference, string> = {
  system: "Según el sistema",
  light: "Claro",
  dark: "Oscuro",
};

interface ThemeSelectProps {
  value: ThemePreference;
  onChange(preference: ThemePreference): void;
}

export function ThemeSelect({ value, onChange }: ThemeSelectProps) {
  return (
    <label className="theme-select">
      Tema
      <select
        value={value}
        onChange={(event) => {
          if (isThemePreference(event.target.value)) {
            onChange(event.target.value);
          }
        }}
      >
        {THEME_PREFERENCES.map((preference) => (
          <option key={preference} value={preference}>
            {THEME_LABELS[preference]}
          </option>
        ))}
      </select>
    </label>
  );
}
