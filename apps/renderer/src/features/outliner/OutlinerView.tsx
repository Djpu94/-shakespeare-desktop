import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type {
  BinderNode,
  DocumentLabelColor,
  DocumentStatus,
} from "@shakespeare/shared";
import { describeBinderError } from "../binder/binder-api.js";
import { InlineAlert } from "../../components/InlineAlert.js";
import { moveBinderNodeInList } from "../binder/binder-move.js";
import type { BinderApi } from "../binder/binder-types.js";
import {
  DOCUMENT_LABEL_COLOR_OPTIONS,
  DOCUMENT_LABEL_COLOR_LABELS,
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_STATUS_OPTIONS,
  readDocumentMetadataDraft,
} from "../inspector/inspector-metadata.js";
import {
  InvalidDocumentFieldError,
  saveBinderTitle,
  saveDocumentMetadata,
} from "../inspector/inspector-commands.js";
import {
  buildOutlinerRows,
  clampColumnWidth,
  type OutlinerColumnWidthStore,
  type OutlinerColumnId,
  type OutlinerColumnWidths,
  type OutlinerRow,
  type OutlinerSort,
} from "./outliner-model.js";

type EditableColumn = "title" | "synopsis" | "status" | "label";

interface EditingCell {
  readonly nodeId: string;
  readonly column: EditableColumn;
}

interface ColumnDefinition {
  readonly id: OutlinerColumnId;
  readonly label: string;
}

const COLUMNS: readonly ColumnDefinition[] = [
  { id: "title", label: "Título" },
  { id: "synopsis", label: "Sinopsis" },
  { id: "status", label: "Estado" },
  { id: "label", label: "Etiqueta" },
  { id: "wordCount", label: "Palabras" },
];

const EDITABLE_COLUMNS: ReadonlySet<OutlinerColumnId> =
  new Set<OutlinerColumnId>(["title", "synopsis", "status", "label"]);

export const OUTLINER_RESIZE_STEP = 16;
const INDENT_PX = 18;

export interface OutlinerViewProps {
  api: BinderApi;
  projectId: string;
  nodes: BinderNode[];
  onNodesChange: (nodes: BinderNode[]) => void;
  onOpenNode: (node: BinderNode) => void;
  widthStore: OutlinerColumnWidthStore;
}

function displayValue(row: OutlinerRow, column: OutlinerColumnId): string {
  switch (column) {
    case "title":
      return row.node.title;
    case "synopsis":
      return row.metadata.synopsis === ""
        ? "Sin sinopsis"
        : row.metadata.synopsis;
    case "status":
      return DOCUMENT_STATUS_LABELS[row.metadata.status];
    case "label":
      return row.metadata.labelColor === null
        ? "Sin etiqueta"
        : DOCUMENT_LABEL_COLOR_LABELS[row.metadata.labelColor];
    case "wordCount":
      return String(row.wordCount);
  }
}

/**
 * Table view of the binder hierarchy with inline metadata editing. Reads and
 * writes the shared `nodes` list through the Binder's move operation and the
 * Inspector's validated commands, so every view stays in sync.
 */
export function OutlinerView({
  api,
  projectId,
  nodes,
  onNodesChange,
  onOpenNode,
  widthStore,
}: OutlinerViewProps) {
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [sort, setSort] = useState<OutlinerSort | null>(null);
  const [widths, setWidths] = useState<OutlinerColumnWidths>(() =>
    widthStore.read(projectId),
  );
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [editValue, setEditValue] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const editingRef = useRef<EditingCell | null>(null);
  const widthsRef = useRef(widths);
  const resizeRef = useRef<{
    column: OutlinerColumnId;
    startX: number;
    startWidth: number;
  } | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const expandedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const node of nodes) {
      if (node.kind === "folder" && !collapsedIds.has(node.id)) {
        ids.add(node.id);
      }
    }
    return ids;
  }, [nodes, collapsedIds]);

  const rows = useMemo(
    () => buildOutlinerRows(nodes, expandedIds, sort),
    [nodes, expandedIds, sort],
  );

  function focusRow(nodeId: string): void {
    requestAnimationFrame(() =>
      tableRef.current
        ?.querySelector<HTMLElement>(`tr[data-node-id="${nodeId}"]`)
        ?.focus(),
    );
  }

  function setEditingCell(cell: EditingCell | null, value = ""): void {
    editingRef.current = cell;
    setEditing(cell);
    setEditValue(value);
  }

  async function runOperation(operation: () => Promise<void>): Promise<void> {
    if (pendingRef.current) {
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setErrorMessage(null);
    setAnnouncement("");
    try {
      await operation();
    } catch (error) {
      setErrorMessage(
        error instanceof InvalidDocumentFieldError
          ? error.message
          : describeBinderError(error),
      );
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  function startEditing(node: BinderNode, column: EditableColumn): void {
    setErrorMessage(null);
    const draft = readDocumentMetadataDraft(node.metadata);
    const value =
      column === "title"
        ? node.title
        : column === "synopsis"
          ? draft.synopsis
          : "";
    setEditingCell({ nodeId: node.id, column }, value);
  }

  function cancelEditing(nodeId: string): void {
    setEditingCell(null);
    focusRow(nodeId);
  }

  function commitEdit(
    node: BinderNode,
    column: EditableColumn,
    value: string,
  ): void {
    const current = editingRef.current;
    if (
      current === null ||
      current.nodeId !== node.id ||
      current.column !== column
    ) {
      return;
    }

    const draft = readDocumentMetadataDraft(node.metadata);
    const unchanged =
      column === "title"
        ? value.trim() === node.title
        : column === "synopsis"
          ? value === draft.synopsis
          : column === "status"
            ? value === draft.status
            : (value === "" ? null : value) === draft.labelColor;
    if (unchanged) {
      cancelEditing(node.id);
      return;
    }

    // Validation or IPC failures leave the cell in edit mode so the user can fix it.
    void runOperation(async () => {
      const updated =
        column === "title"
          ? await saveBinderTitle(api, node, value)
          : column === "synopsis"
            ? await saveDocumentMetadata(api, node, { synopsis: value })
            : column === "status"
              ? await saveDocumentMetadata(api, node, {
                  status: value as DocumentStatus,
                })
              : await saveDocumentMetadata(api, node, {
                  labelColor:
                    value === "" ? null : (value as DocumentLabelColor),
                });

      editingRef.current = null;
      setEditing(null);
      onNodesChange(
        nodes.map((candidate) =>
          candidate.id === updated.id ? updated : candidate,
        ),
      );
      focusRow(updated.id);
      const columnLabel = COLUMNS.find((c) => c.id === column)?.label ?? "";
      setAnnouncement(`${columnLabel} de «${updated.title}» guardado.`);
    });
  }

  function reorder(row: OutlinerRow, offset: number): void {
    if (sort !== null) {
      setAnnouncement("Quita el orden por columna para reordenar.");
      return;
    }
    const target = row.siblingIndex + offset;
    if (target < 0) {
      setAnnouncement("«" + row.node.title + "» ya está al principio.");
      return;
    }
    if (target >= row.siblingCount) {
      setAnnouncement("«" + row.node.title + "» ya está al final.");
      return;
    }

    void runOperation(async () => {
      const result = await moveBinderNodeInList(api, nodes, {
        nodeId: row.node.id,
        parentId: row.node.parentId,
        position: target,
      });
      onNodesChange(result.nodes);
      focusRow(result.moved.id);
      setAnnouncement(
        `«${result.moved.title}» pasó a la posición ${result.moved.position + 1} de ${row.siblingCount}.`,
      );
    });
  }

  function toggleExpanded(nodeId: string): void {
    setCollapsedIds((current) => {
      const next = new Set(current);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }

  function setExpanded(nodeId: string, expanded: boolean): void {
    if (expanded === !collapsedIds.has(nodeId)) {
      return;
    }
    toggleExpanded(nodeId);
  }

  function toggleSort(column: OutlinerColumnId): void {
    setSort((current) => {
      if (current?.column !== column) {
        return { column, direction: "asc" };
      }
      if (current.direction === "asc") {
        return { column, direction: "desc" };
      }
      return null;
    });
  }

  function focusSibling(rowIndex: number, offset: number): void {
    const target = rows[rowIndex + offset];
    if (target !== undefined) {
      focusRow(target.node.id);
    }
  }

  function handleRowKeyDown(
    event: KeyboardEvent<HTMLTableRowElement>,
    row: OutlinerRow,
    rowIndex: number,
  ): void {
    if (event.target !== event.currentTarget) {
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (event.altKey) {
          reorder(row, 1);
        } else {
          focusSibling(rowIndex, 1);
        }
        return;
      case "ArrowUp":
        event.preventDefault();
        if (event.altKey) {
          reorder(row, -1);
        } else {
          focusSibling(rowIndex, -1);
        }
        return;
      case "ArrowRight":
        if (row.node.kind === "folder" && row.hasChildren) {
          event.preventDefault();
          setExpanded(row.node.id, true);
        }
        return;
      case "ArrowLeft":
        if (row.node.kind === "folder" && row.hasChildren) {
          event.preventDefault();
          setExpanded(row.node.id, false);
        }
        return;
      case "Enter":
        event.preventDefault();
        if (row.node.kind === "folder") {
          toggleExpanded(row.node.id);
        } else {
          onOpenNode(row.node);
        }
        return;
      case "F2":
        if (row.node.kind !== "folder") {
          event.preventDefault();
          startEditing(row.node, "title");
        }
        return;
    }
  }

  function handleEditKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    node: BinderNode,
    column: EditableColumn,
  ): void {
    if (event.key === "Enter") {
      event.preventDefault();
      commitEdit(node, column, event.currentTarget.value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEditing(node.id);
    }
  }

  function resizeColumn(column: OutlinerColumnId, width: number): void {
    const next = { ...widthsRef.current, [column]: clampColumnWidth(width) };
    widthsRef.current = next;
    setWidths(next);
  }

  function persistWidths(): void {
    widthStore.write(projectId, widthsRef.current);
  }

  function handleResizeKeyDown(
    event: KeyboardEvent<HTMLDivElement>,
    column: OutlinerColumnId,
  ): void {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      return;
    }
    event.preventDefault();
    const delta =
      event.key === "ArrowLeft" ? -OUTLINER_RESIZE_STEP : OUTLINER_RESIZE_STEP;
    resizeColumn(column, widthsRef.current[column] + delta);
    persistWidths();
  }

  function handleResizePointerDown(
    event: PointerEvent<HTMLDivElement>,
    column: OutlinerColumnId,
  ): void {
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = {
      column,
      startX: event.clientX,
      startWidth: widthsRef.current[column],
    };
  }

  function handleResizePointerMove(event: PointerEvent<HTMLDivElement>): void {
    const drag = resizeRef.current;
    if (drag === null) {
      return;
    }
    resizeColumn(drag.column, drag.startWidth + event.clientX - drag.startX);
  }

  function handleResizePointerUp(): void {
    if (resizeRef.current === null) {
      return;
    }
    resizeRef.current = null;
    persistWidths();
  }

  function renderEditor(row: OutlinerRow, column: EditableColumn) {
    const node = row.node;
    if (column === "status") {
      return (
        <select
          aria-label={`Estado de «${node.title}»`}
          autoFocus
          defaultValue={row.metadata.status}
          onChange={(event) =>
            commitEdit(node, column, event.currentTarget.value)
          }
          onBlur={() => {
            if (!pendingRef.current) {
              cancelEditing(node.id);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              cancelEditing(node.id);
            }
          }}
        >
          {DOCUMENT_STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }

    if (column === "label") {
      return (
        <select
          aria-label={`Etiqueta de «${node.title}»`}
          autoFocus
          defaultValue={row.metadata.labelColor ?? ""}
          onChange={(event) =>
            commitEdit(node, column, event.currentTarget.value)
          }
          onBlur={() => {
            if (!pendingRef.current) {
              cancelEditing(node.id);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              cancelEditing(node.id);
            }
          }}
        >
          <option value="">Sin etiqueta</option>
          {DOCUMENT_LABEL_COLOR_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }

    return (
      <input
        aria-label={`${column === "title" ? "Título" : "Sinopsis"} de «${node.title}»`}
        autoFocus
        className="outliner-cell-input"
        type="text"
        value={editValue}
        onChange={(event) => setEditValue(event.currentTarget.value)}
        onBlur={(event) => commitEdit(node, column, event.currentTarget.value)}
        onKeyDown={(event) => handleEditKeyDown(event, node, column)}
      />
    );
  }

  function renderCell(row: OutlinerRow, column: OutlinerColumnId) {
    const isEditing =
      editing !== null &&
      editing.nodeId === row.node.id &&
      editing.column === column;
    if (isEditing && EDITABLE_COLUMNS.has(column)) {
      return renderEditor(row, column as EditableColumn);
    }

    const value = displayValue(row, column);
    if (!EDITABLE_COLUMNS.has(column) || row.node.kind === "folder") {
      return <span className="outliner-cell-text">{value}</span>;
    }

    return (
      <button
        type="button"
        className="outliner-cell-button"
        aria-label={`Editar ${COLUMNS.find((c) => c.id === column)?.label.toLowerCase()} de «${row.node.title}»: ${value}`}
        onClick={() => startEditing(row.node, column as EditableColumn)}
      >
        {value}
      </button>
    );
  }

  const ariaSort = (column: OutlinerColumnId) => {
    if (sort?.column !== column) {
      return "none" as const;
    }
    return sort.direction === "asc"
      ? ("ascending" as const)
      : ("descending" as const);
  };

  return (
    <section className="outliner" aria-label="Esquema del proyecto">
      <header className="outliner-header">
        <h2>Esquema</h2>
        <p className="outliner-hint">
          Alt+↑/↓ reordena · ←/→ contrae o expande · Enter abre · F2 edita el
          título
        </p>
      </header>

      {errorMessage !== null && (
        <InlineAlert className="outliner-error" message={errorMessage} />
      )}
      <p role="status" aria-live="polite" className="outliner-status">
        {pending ? "Guardando…" : announcement}
      </p>

      {rows.length === 0 ? (
        <p className="outliner-empty">
          Este proyecto todavía no tiene escenas ni carpetas.
        </p>
      ) : (
        <div className="outliner-scroll">
          <table
            ref={tableRef}
            className="outliner-table"
            role="treegrid"
            aria-label="Esquema jerárquico del proyecto"
            aria-rowcount={rows.length + 1}
          >
            <colgroup>
              {COLUMNS.map((column) => (
                <col key={column.id} style={{ width: widths[column.id] }} />
              ))}
            </colgroup>
            <thead>
              <tr role="row">
                {COLUMNS.map((column) => (
                  <th
                    key={column.id}
                    scope="col"
                    aria-sort={ariaSort(column.id)}
                    className="outliner-th"
                  >
                    <button
                      type="button"
                      className="outliner-sort"
                      onClick={() => toggleSort(column.id)}
                    >
                      {column.label}
                      <span aria-hidden="true">
                        {sort?.column === column.id
                          ? sort.direction === "asc"
                            ? " ▲"
                            : " ▼"
                          : ""}
                      </span>
                    </button>
                    <div
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={`Ancho de la columna ${column.label}`}
                      aria-valuemin={72}
                      aria-valuemax={720}
                      aria-valuenow={widths[column.id]}
                      tabIndex={0}
                      className="outliner-resizer"
                      onKeyDown={(event) =>
                        handleResizeKeyDown(event, column.id)
                      }
                      onPointerDown={(event) =>
                        handleResizePointerDown(event, column.id)
                      }
                      onPointerMove={handleResizePointerMove}
                      onPointerUp={handleResizePointerUp}
                      onPointerCancel={handleResizePointerUp}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr
                  key={row.node.id}
                  role="row"
                  data-node-id={row.node.id}
                  aria-level={row.level}
                  aria-posinset={row.siblingIndex + 1}
                  aria-setsize={row.siblingCount}
                  aria-expanded={row.hasChildren ? row.expanded : undefined}
                  tabIndex={0}
                  className="outliner-row"
                  onKeyDown={(event) => handleRowKeyDown(event, row, rowIndex)}
                  onFocus={(event) => {
                    if (event.target === event.currentTarget) {
                      setAnnouncement(
                        `${row.node.title}, nivel ${row.level}, ${row.siblingIndex + 1} de ${row.siblingCount}.`,
                      );
                    }
                  }}
                >
                  {COLUMNS.map((column) => (
                    <td
                      key={column.id}
                      role="gridcell"
                      className={`outliner-td outliner-td-${column.id}`}
                      style={
                        column.id === "title"
                          ? {
                              paddingInlineStart:
                                (row.level - 1) * INDENT_PX + 8,
                            }
                          : undefined
                      }
                    >
                      <div className="outliner-cell-content">
                        {column.id === "title" && (
                          <span className="outliner-title-prefix">
                            {row.hasChildren ? (
                              <button
                                type="button"
                                className="outliner-toggle"
                                aria-expanded={row.expanded}
                                aria-label={`${row.expanded ? "Contraer" : "Expandir"} «${row.node.title}»`}
                                onClick={() => toggleExpanded(row.node.id)}
                              >
                                {row.expanded ? "▾" : "▸"}
                              </button>
                            ) : (
                              <span className="outliner-toggle-spacer" />
                            )}
                          </span>
                        )}
                        {renderCell(row, column.id)}
                        {column.id === "title" &&
                          row.node.kind !== "folder" && (
                            <button
                              type="button"
                              className="outliner-open"
                              aria-label={`Abrir «${row.node.title}» en el editor`}
                              onClick={() => onOpenNode(row.node)}
                            >
                              Abrir
                            </button>
                          )}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
