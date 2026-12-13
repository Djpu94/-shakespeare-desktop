import {
  MAX_FICTION_SHORT_TEXT_LENGTH,
  MAX_FICTION_TEXT_LENGTH,
} from "@shakespeare/shared";
import type { CharacterFieldsDraft } from "./fiction-fields.js";

interface CharacterEditorProps {
  fields: CharacterFieldsDraft;
  onChange(patch: Partial<CharacterFieldsDraft>): void;
}

export function CharacterEditor({ fields, onChange }: CharacterEditorProps) {
  return (
    <fieldset className="fiction-kind-fields">
      <legend>Ficha del personaje</legend>
      <label>
        Rol en la historia
        <input
          type="text"
          maxLength={MAX_FICTION_SHORT_TEXT_LENGTH}
          value={fields.role}
          onChange={(event) => onChange({ role: event.target.value })}
        />
      </label>
      <label>
        Edad
        <input
          type="text"
          maxLength={MAX_FICTION_SHORT_TEXT_LENGTH}
          value={fields.age}
          onChange={(event) => onChange({ age: event.target.value })}
        />
      </label>
      <label>
        Apariencia
        <textarea
          maxLength={MAX_FICTION_TEXT_LENGTH}
          value={fields.appearance}
          onChange={(event) => onChange({ appearance: event.target.value })}
        />
      </label>
      <label>
        Objetivo
        <textarea
          maxLength={MAX_FICTION_TEXT_LENGTH}
          value={fields.goal}
          onChange={(event) => onChange({ goal: event.target.value })}
        />
      </label>
      <label>
        Defecto
        <textarea
          maxLength={MAX_FICTION_TEXT_LENGTH}
          value={fields.flaw}
          onChange={(event) => onChange({ flaw: event.target.value })}
        />
      </label>
      <label>
        Arco del personaje
        <textarea
          maxLength={MAX_FICTION_TEXT_LENGTH}
          value={fields.arc}
          onChange={(event) => onChange({ arc: event.target.value })}
        />
      </label>
    </fieldset>
  );
}
