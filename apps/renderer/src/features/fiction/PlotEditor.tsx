import {
  MAX_FICTION_TEXT_LENGTH,
  PLOT_BEAT_STATUSES,
  PLOT_BEAT_TYPES,
  type BinderNode,
} from "@shakespeare/shared";
import {
  PLOT_BEAT_STATUS_LABELS,
  PLOT_BEAT_TYPE_LABELS,
  type PlotFieldsDraft,
} from "./fiction-fields.js";

type FictionOption = Pick<BinderNode, "id" | "title">;

interface PlotEditorProps {
  fields: PlotFieldsDraft;
  characters: readonly FictionOption[];
  locations: readonly FictionOption[];
  onChange(patch: Partial<PlotFieldsDraft>): void;
}

interface LinkPickerProps {
  legend: string;
  emptyText: string;
  options: readonly FictionOption[];
  selectedIds: readonly string[];
  onChange(ids: string[]): void;
}

function LinkPicker({
  legend,
  emptyText,
  options,
  selectedIds,
  onChange,
}: LinkPickerProps) {
  const optionIds = new Set(options.map((option) => option.id));
  const staleIds = selectedIds.filter((id) => !optionIds.has(id));

  function toggle(id: string, checked: boolean) {
    const next = checked
      ? [...selectedIds, id]
      : selectedIds.filter((item) => item !== id);
    onChange(next);
  }

  return (
    <fieldset className="fiction-tags">
      <legend>{legend}</legend>
      {options.length === 0 && staleIds.length === 0 && (
        <p className="fiction-empty">{emptyText}</p>
      )}
      {options.map((option) => (
        <label key={option.id} className="fiction-link-option">
          <input
            type="checkbox"
            checked={selectedIds.includes(option.id)}
            onChange={(event) => toggle(option.id, event.target.checked)}
          />
          {option.title}
        </label>
      ))}
      {staleIds.length > 0 && (
        <ul
          className="fiction-tag-list"
          aria-label={`${legend} no encontradas`}
        >
          {staleIds.map((id) => (
            <li className="fiction-tag" key={id}>
              Ficha eliminada
              <button
                className="fiction-tag-remove"
                aria-label="Quitar vínculo con ficha eliminada"
                type="button"
                onClick={() =>
                  onChange(selectedIds.filter((item) => item !== id))
                }
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

export function PlotEditor({
  fields,
  characters,
  locations,
  onChange,
}: PlotEditorProps) {
  return (
    <fieldset className="fiction-kind-fields">
      <legend>Ficha de la trama</legend>
      <label>
        Tipo de beat
        <select
          value={fields.beatType ?? ""}
          onChange={(event) =>
            onChange({
              beatType:
                PLOT_BEAT_TYPES.find((type) => type === event.target.value) ??
                null,
            })
          }
        >
          <option value="">Sin definir</option>
          {PLOT_BEAT_TYPES.map((type) => (
            <option key={type} value={type}>
              {PLOT_BEAT_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Estado del beat
        <select
          value={fields.beatStatus ?? ""}
          onChange={(event) =>
            onChange({
              beatStatus:
                PLOT_BEAT_STATUSES.find(
                  (status) => status === event.target.value,
                ) ?? null,
            })
          }
        >
          <option value="">Sin definir</option>
          {PLOT_BEAT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {PLOT_BEAT_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Consecuencias
        <textarea
          maxLength={MAX_FICTION_TEXT_LENGTH}
          value={fields.consequences}
          onChange={(event) => onChange({ consequences: event.target.value })}
        />
      </label>
      <LinkPicker
        legend="Personajes implicados"
        emptyText="Aún no hay personajes."
        options={characters}
        selectedIds={fields.characterIds}
        onChange={(characterIds) => onChange({ characterIds })}
      />
      <LinkPicker
        legend="Lugares implicados"
        emptyText="Aún no hay lugares."
        options={locations}
        selectedIds={fields.locationIds}
        onChange={(locationIds) => onChange({ locationIds })}
      />
    </fieldset>
  );
}
