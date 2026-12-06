import { useMemo, useRef, useState } from "react";
import type { DragEvent, KeyboardEvent } from "react";
import type { BinderNode } from "@shakespeare/shared";
import { unwrapIpcResult } from "../../lib/ipc-result.js";
import { describeBinderError } from "../binder/binder-api.js";
import { moveBinderNodeInList } from "../binder/binder-move.js";
import { getBinderChildren, resolveBinderDrop } from "../binder/binder-tree.js";
import type { BinderDropPlacement } from "../binder/binder-tree.js";
import { BINDER_KIND_LABELS, type BinderApi } from "../binder/binder-types.js";
import {
  DOCUMENT_LABEL_COLOR_LABELS,
  DOCUMENT_STATUS_LABELS,
  readDocumentMetadataDraft,
} from "../inspector/inspector-metadata.js";

export const NEW_SCENE_TITLE = "Nueva escena";
const MAX_TITLE_LENGTH = 200;

const LABEL_COLOR_HEX: Record<string, string> = {
  red: "#c0392b",
  orange: "#e67e22",
  yellow: "#f1c40f",
  green: "#27ae60",
  blue: "#2980b9",
  purple: "#8e44ad",
  gray: "#7f8c8d",
};

interface DropTarget {
  nodeId: string;
  placement: BinderDropPlacement;
}

export interface CorkboardViewProps {
  api: BinderApi;
  projectId: string;
  folder: BinderNode;
  nodes: BinderNode[];
  onNodesChange: (nodes: BinderNode[]) => void;
  onOpenNode: (node: BinderNode) => void;
}

/**
 * Card view of the selected folder's children. It reads the shared `nodes`
 * list and writes through the same IPC operations as the Binder, so both views
 * reflect every change after the owner replaces the list.
 */
export function CorkboardView({
  api,
  projectId,
  folder,
  nodes,
  onNodesChange,
  onOpenNode,
}: CorkboardViewProps) {
  const children = useMemo(
    () => getBinderChildren(nodes, folder.id),
    [nodes, folder.id],
  );
  const gridRef = useRef<HTMLUListElement>(null);
  const pendingRef = useRef(false);
  const editingIdRef = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  function setEditing(nodeId: string | null, title = ""): void {
    editingIdRef.current = nodeId;
    setEditingId(nodeId);
    setEditTitle(title);
  }

  function focusCard(nodeId: string): void {
    requestAnimationFrame(() =>
      gridRef.current
        ?.querySelector<HTMLElement>(`[data-node-id="${nodeId}"]`)
        ?.focus(),
    );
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
      setErrorMessage(describeBinderError(error));
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  function moveCard(
    node: BinderNode,
    parentId: string | null,
    position: number,
  ): void {
    if (node.parentId === parentId && node.position === position) {
      setAnnouncement("La tarjeta ya está en esa posición.");
      focusCard(node.id);
      return;
    }

    void runOperation(async () => {
      const result = await moveBinderNodeInList(api, nodes, {
        nodeId: node.id,
        parentId,
        position,
      });
      onNodesChange(result.nodes);
      focusCard(result.moved.id);
      setAnnouncement(
        `«${result.moved.title}» pasó a la posición ${result.moved.position + 1} de ${children.length}.`,
      );
    });
  }

  function moveByOffset(node: BinderNode, offset: number): void {
    const target = children.findIndex((child) => child.id === node.id) + offset;
    if (target < 0) {
      setAnnouncement("La tarjeta ya está al principio.");
      return;
    }
    if (target >= children.length) {
      setAnnouncement("La tarjeta ya está al final.");
      return;
    }
    moveCard(node, folder.id, target);
  }

  function handleCreateScene(): void {
    void runOperation(async () => {
      const created = unwrapIpcResult(
        await api.createBinderNode({
          projectId,
          parentId: folder.id,
          kind: "scene",
          title: NEW_SCENE_TITLE,
          content: "",
          metadata: {},
        }),
      );
      onNodesChange([...nodes, created]);
      setEditing(created.id, created.title);
      setAnnouncement(`«${created.title}» se creó en «${folder.title}».`);
    });
  }

  function startEditing(node: BinderNode): void {
    setErrorMessage(null);
    setEditing(node.id, node.title);
  }

  function cancelEditing(nodeId: string): void {
    setEditing(null);
    focusCard(nodeId);
  }

  function commitTitle(node: BinderNode): void {
    if (editingIdRef.current !== node.id) {
      return;
    }
    const title = editTitle.trim();
    if (title === "") {
      setErrorMessage("El título es obligatorio.");
      return;
    }
    if (title.length > MAX_TITLE_LENGTH) {
      setErrorMessage(
        `El título no puede superar ${MAX_TITLE_LENGTH} caracteres.`,
      );
      return;
    }
    if (title === node.title) {
      cancelEditing(node.id);
      return;
    }

    void runOperation(async () => {
      const updated = unwrapIpcResult(
        await api.updateBinderNode({ nodeId: node.id, title }),
      );
      onNodesChange(
        nodes.map((candidate) =>
          candidate.id === updated.id ? updated : candidate,
        ),
      );
      setEditing(null);
      focusCard(updated.id);
      setAnnouncement(`Título cambiado a «${updated.title}».`);
    });
  }

  function handleCardKeyDown(
    event: KeyboardEvent<HTMLElement>,
    node: BinderNode,
  ): void {
    if (event.target !== event.currentTarget || editingId === node.id) {
      return;
    }
    if (
      event.altKey &&
      (event.key === "ArrowLeft" || event.key === "ArrowUp")
    ) {
      event.preventDefault();
      moveByOffset(node, -1);
    } else if (
      event.altKey &&
      (event.key === "ArrowRight" || event.key === "ArrowDown")
    ) {
      event.preventDefault();
      moveByOffset(node, 1);
    } else if (event.key === "F2") {
      event.preventDefault();
      startEditing(node);
    } else if (event.key === "Enter") {
      event.preventDefault();
      onOpenNode(node);
    }
  }

  function handleDragStart(event: DragEvent<HTMLElement>, node: BinderNode) {
    if (pendingRef.current) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", node.id);
    setDraggedId(node.id);
  }

  function handleDragOver(event: DragEvent<HTMLElement>, node: BinderNode) {
    if (draggedId === null || draggedId === node.id) {
      return;
    }
    event.preventDefault();
    const rectangle = event.currentTarget.getBoundingClientRect();
    const placement: BinderDropPlacement =
      event.clientX < rectangle.left + rectangle.width / 2 ? "before" : "after";
    if (dropTarget?.nodeId !== node.id || dropTarget.placement !== placement) {
      setDropTarget({ nodeId: node.id, placement });
    }
  }

  function clearDrag(): void {
    setDraggedId(null);
    setDropTarget(null);
  }

  function handleDrop(event: DragEvent<HTMLElement>, node: BinderNode) {
    event.preventDefault();
    const placement =
      dropTarget?.nodeId === node.id ? dropTarget.placement : null;
    const dragged = draggedId;
    clearDrag();
    if (dragged === null || placement === null) {
      return;
    }
    const destination = resolveBinderDrop(nodes, dragged, node.id, placement);
    const draggedNode = nodes.find((candidate) => candidate.id === dragged);
    if (destination === null || draggedNode === undefined) {
      return;
    }
    moveCard(draggedNode, destination.parentId, destination.position);
  }

  return (
    <section aria-labelledby="corkboard-title" className="corkboard">
      <header className="corkboard-header">
        <div>
          <p className="eyebrow">Corkboard</p>
          <h3 id="corkboard-title">Tablero de tarjetas</h3>
          <p className="corkboard-hint">
            Alt + flechas para reordenar, F2 para renombrar y Enter o doble clic
            para abrir.
          </p>
        </div>
        <button
          className="primary-button"
          disabled={pending}
          onClick={handleCreateScene}
          type="button"
        >
          Nueva escena
        </button>
      </header>

      {errorMessage !== null && (
        <p className="error-message" role="alert">
          {errorMessage}
        </p>
      )}
      <p aria-live="polite" className="visually-hidden" role="status">
        {announcement}
      </p>

      {children.length === 0 ? (
        <p className="corkboard-empty">
          Esta carpeta no tiene tarjetas todavía. Crea una escena para empezar.
        </p>
      ) : (
        <ul
          aria-label="Tarjetas de la carpeta"
          className="corkboard-grid"
          ref={gridRef}
        >
          {children.map((node, index) => {
            const draft = readDocumentMetadataDraft(node.metadata);
            const isEditing = editingId === node.id;
            const dropClass =
              dropTarget?.nodeId === node.id
                ? `corkboard-cell--drop-${dropTarget.placement}`
                : "";
            return (
              <li
                className={`corkboard-cell ${dropClass}`.trim()}
                key={node.id}
              >
                <article
                  aria-label={`${node.title}, ${BINDER_KIND_LABELS[node.kind]}, posición ${index + 1} de ${children.length}`}
                  className={`corkboard-card${draggedId === node.id ? " corkboard-card--dragging" : ""}`}
                  data-node-id={node.id}
                  draggable={!pending && !isEditing}
                  onDoubleClick={() => onOpenNode(node)}
                  onDragEnd={clearDrag}
                  onDragOver={(event) => handleDragOver(event, node)}
                  onDragStart={(event) => handleDragStart(event, node)}
                  onDrop={(event) => handleDrop(event, node)}
                  onKeyDown={(event) => handleCardKeyDown(event, node)}
                  tabIndex={0}
                >
                  <header className="corkboard-card-header">
                    <span className="corkboard-card-kind">
                      {BINDER_KIND_LABELS[node.kind]}
                    </span>
                    {draft.labelColor !== null && (
                      <span
                        aria-label={`Etiqueta ${DOCUMENT_LABEL_COLOR_LABELS[draft.labelColor]}`}
                        className="corkboard-card-label"
                        role="img"
                        style={{
                          backgroundColor: LABEL_COLOR_HEX[draft.labelColor],
                        }}
                      />
                    )}
                  </header>

                  {isEditing ? (
                    <input
                      aria-label="Título de la tarjeta"
                      autoFocus
                      className="corkboard-card-input"
                      maxLength={MAX_TITLE_LENGTH}
                      onBlur={() => commitTitle(node)}
                      onChange={(event) => setEditTitle(event.target.value)}
                      onKeyDown={(event) => {
                        event.stopPropagation();
                        if (event.key === "Enter") {
                          event.preventDefault();
                          commitTitle(node);
                        } else if (event.key === "Escape") {
                          event.preventDefault();
                          cancelEditing(node.id);
                        }
                      }}
                      value={editTitle}
                    />
                  ) : (
                    <h4 className="corkboard-card-title">{node.title}</h4>
                  )}

                  <p className="corkboard-card-excerpt">
                    {draft.synopsis.trim() === ""
                      ? "Sin sinopsis"
                      : draft.synopsis}
                  </p>

                  <footer className="corkboard-card-footer">
                    <span>
                      {node.metadata.status !== undefined
                        ? DOCUMENT_STATUS_LABELS[draft.status]
                        : node.kind === "folder"
                          ? `${getBinderChildren(nodes, node.id).length} elementos`
                          : ""}
                    </span>
                    {!isEditing && (
                      <button
                        aria-label={`Renombrar ${node.title}`}
                        className="corkboard-card-rename"
                        disabled={pending}
                        onClick={(event) => {
                          event.stopPropagation();
                          startEditing(node);
                        }}
                        onDoubleClick={(event) => event.stopPropagation()}
                        type="button"
                      >
                        Renombrar
                      </button>
                    )}
                  </footer>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
