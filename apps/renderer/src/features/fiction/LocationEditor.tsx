import {
  LOCATION_TYPES,
  MAX_FICTION_SHORT_TEXT_LENGTH,
  MAX_FICTION_TEXT_LENGTH,
} from "@shakespeare/shared";
import {
  LOCATION_TYPE_LABELS,
  type LocationFieldsDraft,
} from "./fiction-fields.js";

interface LocationEditorProps {
  fields: LocationFieldsDraft;
  onChange(patch: Partial<LocationFieldsDraft>): void;
}

export function LocationEditor({ fields, onChange }: LocationEditorProps) {
  return (
    <fieldset className="fiction-kind-fields">
      <legend>Ficha del lugar</legend>
      <label>
        Tipo de lugar
        <select
          value={fields.locationType ?? ""}
          onChange={(event) =>
            onChange({
              locationType:
                LOCATION_TYPES.find((type) => type === event.target.value) ??
                null,
            })
          }
        >
          <option value="">Sin definir</option>
          {LOCATION_TYPES.map((type) => (
            <option key={type} value={type}>
              {LOCATION_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Época
        <input
          type="text"
          maxLength={MAX_FICTION_SHORT_TEXT_LENGTH}
          value={fields.era}
          onChange={(event) => onChange({ era: event.target.value })}
        />
      </label>
      <label>
        Atmósfera
        <textarea
          maxLength={MAX_FICTION_TEXT_LENGTH}
          value={fields.atmosphere}
          onChange={(event) => onChange({ atmosphere: event.target.value })}
        />
      </label>
      <label>
        Importancia para la historia
        <textarea
          maxLength={MAX_FICTION_TEXT_LENGTH}
          value={fields.importance}
          onChange={(event) => onChange({ importance: event.target.value })}
        />
      </label>
    </fieldset>
  );
}
