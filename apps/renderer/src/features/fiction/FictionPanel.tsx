import type {
  BinderNode,
  BinderNodeKind,
  ShakespeareApi,
} from "@shakespeare/shared";
import {
  buildNarrativeOutline,
  listFictionEntries,
  type FictionEntryKind,
} from "@shakespeare/domain";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { getErrorMessage, unwrapIpcResult } from "../../lib/ipc-result.js";
import type { AutosaveStatus } from "../editor/autosave-controller.js";
import { BINDER_KIND_LABELS } from "../binder/binder-types.js";
import { useInspectorMetadata } from "../inspector/use-inspector-metadata.js";
import {
  buildEntryCreateInput,
  removeNodeSubtree,
  replaceNode,
  validateEntryTitle,
} from "./fiction-entries.js";
import {
  readCharacterFields,
  readLocationFields,
  readPlotFields,
  type FictionFieldsDraft,
} from "./fiction-fields.js";
import { CharacterEditor } from "./CharacterEditor.js";
import { LocationEditor } from "./LocationEditor.js";
import { PlotEditor } from "./PlotEditor.js";
import { InlineAlert } from "../../components/InlineAlert.js";
import "./fiction.css";

export type FictionSectionId = "characters" | "places" | "plot";

type FictionApi = Pick<
  ShakespeareApi,
  | "createBinderNode"
  | "updateBinderNode"
  | "deleteBinderNode"
  | "flushBinderMetadata"
>;

interface FictionSectionCopy {
  kind: FictionEntryKind;
  heading: string;
  newLabel: string;
  emptyText: string;
}

const SECTION_COPY: Record<FictionSectionId, FictionSectionCopy> = {
  characters: {
    kind: "character",
    heading: "Personajes",
    newLabel: "Nombre del personaje",
    emptyText: "Aún no hay personajes.",
  },
  places: {
    kind: "location",
    heading: "Lugares",
    newLabel: "Nombre del lugar",
    emptyText: "Aún no hay lugares.",
  },
  plot: {
    kind: "plot",
    heading: "Trama",
    newLabel: "Nombre de la nota de trama",
    emptyText: "Aún no hay notas de trama.",
  },
};

const SAVE_STATUS_TEXT: Record<AutosaveStatus, string> = {
  saved: "Cambios guardados.",
  pending: "Cambios pendientes.",
  saving: "Guardando…",
  error: "No se pudo guardar.",
};

export interface FictionPanelProps {
  api: FictionApi;
  projectId: string;
  nodes: BinderNode[];
  onNodesChange(nodes: BinderNode[]): void;
  section: FictionSectionId;
}

/**
 * Personajes, lugares y trama. They are binder nodes of kind character,
 * location, and plot, so the tree, search, snapshots, and compilation rules
 * already apply. Editing reuses the inspector's autosave session.
 */
export function FictionPanel({
  api,
  projectId,
  nodes,
  onNodesChange,
  section,
}: FictionPanelProps) {
  const copy = SECTION_COPY[section];
  const entries = listFictionEntries(nodes, copy.kind);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const selected = entries.find((entry) => entry.id === selectedId) ?? null;

  const { session, snapshot } = useInspectorMetadata({
    api,
    node: selected,
    onNodeUpdated: (updated) => onNodesChange(replaceNode(nodes, updated)),
  });

  const saveStatus = snapshot.saveState;
  const characters = listFictionEntries(nodes, "character");
  const locations = listFictionEntries(nodes, "location");

  function updateFields(patch: FictionFieldsDraft) {
    session.updateDraft({
      fields: { ...snapshot.draft.fields, ...patch },
    });
  }

  function renderKindEditor() {
    const fields = snapshot.draft.fields;
    switch (copy.kind) {
      case "character":
        return (
          <CharacterEditor
            fields={readCharacterFields(fields)}
            onChange={updateFields}
          />
        );
      case "location":
        return (
          <LocationEditor
            fields={readLocationFields(fields)}
            onChange={updateFields}
          />
        );
      case "plot":
        return (
          <PlotEditor
            fields={readPlotFields(fields)}
            characters={characters}
            locations={locations}
            onChange={updateFields}
          />
        );
    }
  }


  function select(node: BinderNode) {
    setErrorMessage(null);
    setConfirmingDelete(false);
    setSelectedId(node.id);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = validateEntryTitle(newTitle);
    if (problem !== null) {
      setErrorMessage(problem);
      return;
    }
    try {
      const created = unwrapIpcResult(
        await api.createBinderNode(
          buildEntryCreateInput({
            projectId,
            kind: copy.kind,
            title: newTitle,
          }),
        ),
      );
      onNodesChange([...nodes, created]);
      setNewTitle("");
      setErrorMessage(null);
      setSelectedId(created.id);
      setAnnouncement(`«${created.title}» creado.`);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  async function commitTitle(node: BinderNode, value: string) {
    const title = value.trim();
    if (title === node.title) {
      return;
    }
    const problem = validateEntryTitle(title);
    if (problem !== null) {
      setErrorMessage(problem);
      return;
    }
    try {
      const updated = unwrapIpcResult(
        await api.updateBinderNode({ nodeId: node.id, title }),
      );
      onNodesChange(replaceNode(nodes, updated));
      setErrorMessage(null);
      setAnnouncement(`Nombre actualizado a «${updated.title}».`);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  async function handleDelete(node: BinderNode) {
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    // Persist pending edits first so a save cannot target a deleted node.
    if (!(await session.flush())) {
      setErrorMessage(
        "No se pudieron guardar los cambios pendientes; la ficha no se eliminó.",
      );
      return;
    }
    try {
      unwrapIpcResult(await api.deleteBinderNode(node.id));
      onNodesChange(removeNodeSubtree(nodes, node));
      setSelectedId(null);
      setConfirmingDelete(false);
      setErrorMessage(null);
      setAnnouncement(`«${node.title}» eliminado.`);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  function addTag() {
    const tag = tagDraft.trim();
    if (tag.length === 0) {
      return;
    }
    session.updateDraft({ tags: [...snapshot.draft.tags, tag] });
    setTagDraft("");
  }

  function handleTagKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      addTag();
    }
  }

  function handleEntriesKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(".fiction-entry"),
    );
    const current = buttons.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    if (current === -1) {
      return;
    }
    let next: number;
    if (event.key === "ArrowDown") {
      next = Math.min(current + 1, buttons.length - 1);
    } else if (event.key === "ArrowUp") {
      next = Math.max(current - 1, 0);
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = buttons.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    buttons[next]?.focus();
  }

  const outline = section === "plot" ? buildNarrativeOutline(nodes) : [];

  return (
    <section className="fiction-panel" aria-labelledby={`fiction-${section}`}>
      <div className="fiction-toolbar">
        <h2 id={`fiction-${section}`}>{copy.heading}</h2>

        {section === "plot" && (
          <nav aria-label="Estructura por actos y capítulos">
            <ul className="fiction-outline">
              {outline.map((item) => (
                <li
                  key={item.id}
                  className="fiction-outline-item"
                  style={{ paddingLeft: item.depth * 16 }}
                >
                  {item.title}{" "}
                  <span className="fiction-kind">
                    ({BINDER_KIND_LABELS[item.kind as BinderNodeKind]})
                  </span>
                </li>
              ))}
            </ul>
            {outline.length === 0 && (
              <p className="fiction-empty">
                El manuscrito aún no tiene estructura.
              </p>
            )}
          </nav>
        )}

        <form
          className="fiction-create"
          onSubmit={(event) => void handleCreate(event)}
        >
          <label>
            {copy.newLabel}
            <input
              type="text"
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
            />
          </label>
          <button className="primary-button" type="submit">
            Crear
          </button>
        </form>
      </div>

      {errorMessage !== null && <InlineAlert message={errorMessage} />}

      <div
        className={
          selected !== null
            ? "fiction-layout fiction-layout--with-editor"
            : "fiction-layout"
        }
      >
        {entries.length === 0 ? (
          <div>
            <p className="fiction-empty">{copy.emptyText}</p>
            <p className="fiction-empty">
              Escribe un nombre arriba y pulsa Crear para empezar.
            </p>
          </div>
        ) : (
          <ul
            className="fiction-entries"
            aria-label={copy.heading}
            onKeyDown={handleEntriesKeyDown}
          >
            {entries.map((entry) => (
              <li key={entry.id}>
                <button
                  className="fiction-entry"
                  aria-pressed={entry.id === selectedId}
                  type="button"
                  onClick={() => select(entry)}
                >
                  {entry.title}
                </button>
              </li>
            ))}
          </ul>
        )}

        {entries.length > 0 && selected === null && (
          <p className="fiction-empty">
            Selecciona una ficha para ver y editar sus datos.
          </p>
        )}

        {selected !== null && (
          <div className="fiction-editor">
            <div className="fiction-editor-head">
              <span className="fiction-kind">{copy.heading}</span>
              <p aria-live="polite" className="fiction-save-status">
                {SAVE_STATUS_TEXT[saveStatus.status]}
              </p>
            </div>

            <label>
              Nombre
              <input
                key={selected.id}
                type="text"
                defaultValue={selected.title}
                onBlur={(event) =>
                  void commitTitle(selected, event.currentTarget.value)
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.currentTarget.blur();
                  }
                }}
              />
            </label>

            {renderKindEditor()}

            <label>
              Descripción
              <textarea
                value={snapshot.draft.synopsis}
                onChange={(event) =>
                  session.updateDraft({ synopsis: event.target.value })
                }
              />
            </label>

            <fieldset className="fiction-tags">
              <legend>Etiquetas</legend>
              {snapshot.draft.tags.length === 0 && (
                <p className="fiction-empty">Sin etiquetas.</p>
              )}
              <ul className="fiction-tag-list" aria-label="Etiquetas actuales">
                {snapshot.draft.tags.map((tag) => (
                  <li className="fiction-tag" key={tag}>
                    {tag}
                    <button
                      className="fiction-tag-remove"
                      aria-label={`Quitar etiqueta ${tag}`}
                      type="button"
                      onClick={() =>
                        session.updateDraft({
                          tags: snapshot.draft.tags.filter(
                            (item) => item !== tag,
                          ),
                        })
                      }
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
              <div className="fiction-tag-add">
                <label>
                  Nueva etiqueta
                  <input
                    type="text"
                    value={tagDraft}
                    onChange={(event) => setTagDraft(event.target.value)}
                    onKeyDown={handleTagKeyDown}
                  />
                </label>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={addTag}
                >
                  Añadir etiqueta
                </button>
              </div>
            </fieldset>

            {snapshot.validationError !== null && (
              <InlineAlert message={snapshot.validationError} />
            )}
            {saveStatus.errorMessage !== null && (
              <InlineAlert message={saveStatus.errorMessage} />
            )}

            <div className="fiction-actions">
              <button
                className={
                  confirmingDelete
                    ? "secondary-button fiction-danger"
                    : "secondary-button"
                }
                type="button"
                onClick={() => void handleDelete(selected)}
              >
                {confirmingDelete ? "Confirmar eliminación" : "Eliminar ficha"}
              </button>
              {confirmingDelete && (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                >
                  Cancelar
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <p role="status" className="fiction-announcement">
        {announcement}
      </p>
    </section>
  );
}
