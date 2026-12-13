import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { countRichTextWords } from "@shakespeare/shared";
import type {
  BinderNode,
  BinderSearchResult,
  Project,
  ProjectMode,
} from "@shakespeare/shared";
import {
  BinderPanel,
  ResizableSplitPane,
  countBinderDescendants,
  isDocumentKind,
} from "./features/binder/index.js";
import {
  EditorPanel,
  EditorPreferenceStore,
  FocusModeBar,
  ScriveningsPane,
  buildScriveningsPlan,
  collectScriveningsDocuments,
  useEditorPreferences,
  useEditorWorkspace,
  useFocusMode,
  type ScriveningsHandle,
} from "./features/editor/index.js";
import {
  INSPECTOR_DEFAULT_WIDTH,
  INSPECTOR_NARROW_QUERY,
  InspectorPanel,
  useInspectorMetadata,
  useMatchMedia,
} from "./features/inspector/index.js";
import { CorkboardView } from "./features/corkboard/CorkboardView.js";
import { FictionPanel } from "./features/fiction/FictionPanel.js";
import { OutlinerView } from "./features/outliner/OutlinerView.js";
import { OutlinerColumnWidthStore } from "./features/outliner/outliner-model.js";
import { SnapshotsPanel } from "./features/snapshots/SnapshotsPanel.js";
import { GlobalSearchOverlay } from "./features/search/GlobalSearchOverlay.js";
import { NovelAssistantDialog } from "./features/novel-assistant/NovelAssistantDialog.js";
import { CompilationDialog } from "./features/compilation/CompilationDialog.js";
import { UpdateNotice } from "./features/updates/UpdateNotice.js";
import { getErrorMessage, unwrapIpcResult } from "./lib/ipc-result.js";
import {
  ThemePreferenceStore,
  applyThemePreference,
  type ThemePreference,
} from "./lib/theme-preference.js";
import { ThemeSelect } from "./components/ThemeSelect.js";
import { InlineAlert } from "./components/InlineAlert.js";
import { BrandMark } from "./components/BrandMark.js";

type WorkspaceSection =
  "writing" | "outliner" | "characters" | "places" | "plot";

const outlinerWidthStore = new OutlinerColumnWidthStore(window.localStorage);
const themeStore = new ThemePreferenceStore(window.localStorage);
type DialogState = { kind: "mode-change"; mode: ProjectMode };

const MODE_LABELS: Record<ProjectMode, string> = {
  fiction: "Ficción",
  simple: "Simple",
};

function getInitialDocument(nodes: BinderNode[]): BinderNode | undefined {
  return (
    nodes.find((node) => node.kind === "scene" || node.kind === "document") ??
    nodes.find((node) => isDocumentKind(node.kind))
  );
}

function isProjectMode(value: string): value is ProjectMode {
  return value === "fiction" || value === "simple";
}

function sortProjectsByRecent(projects: Project[]): Project[] {
  return [...projects].sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt),
  );
}

export function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [nodes, setNodes] = useState<BinderNode[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [themePreference, setThemePreference] = useState<ThemePreference>(() =>
    themeStore.read(),
  );
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);

  useEffect(() => {
    applyThemePreference(themePreference, document.documentElement);
  }, [themePreference]);

  function changeTheme(preference: ThemePreference): void {
    themeStore.write(preference);
    setThemePreference(preference);
  }
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [scriveningsFolderId, setScriveningsFolderId] = useState<string | null>(
    null,
  );
  const [scriveningsFocusedId, setScriveningsFocusedId] = useState<
    string | null
  >(null);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [newProjectMode, setNewProjectMode] = useState<ProjectMode>("simple");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsMode, setSettingsMode] = useState<ProjectMode>("simple");
  const [section, setSection] = useState<WorkspaceSection>("writing");
  const [isNovelAssistantOpen, setIsNovelAssistantOpen] = useState(false);
  const [isCompilationOpen, setIsCompilationOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scriveningsRef = useRef<ScriveningsHandle>(null);

  const preferenceStore = useMemo(
    () => new EditorPreferenceStore(window.localStorage),
    [],
  );
  const [editorPreferences, updateEditorPreferences] = useEditorPreferences(
    project?.id ?? null,
    preferenceStore,
  );

  const editor = useEditorWorkspace({
    api: window.shakespeare,
    onNodeUpdated: (updated) => {
      setNodes((current) =>
        current.map((node) => (node.id === updated.id ? updated : node)),
      );
    },
  });

  const editorRef = useRef(editor);
  editorRef.current = editor;
  const scriveningsFolderIdRef = useRef(scriveningsFolderId);
  scriveningsFolderIdRef.current = scriveningsFolderId;

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null;
  const editorNode =
    editor.activeNodeId === null
      ? null
      : (nodes.find((node) => node.id === editor.activeNodeId) ?? null);
  const [inspectorOpen, setInspectorOpen] = useState(
    () => !window.matchMedia(INSPECTOR_NARROW_QUERY).matches,
  );
  const [inspectorWidth, setInspectorWidth] = useState(INSPECTOR_DEFAULT_WIDTH);
  const narrowViewport = useMatchMedia(INSPECTOR_NARROW_QUERY);
  useEffect(() => {
    if (narrowViewport) {
      setInspectorOpen(false);
    }
  }, [narrowViewport]);
  // In Scrivenings the Inspector follows the last focused segment.
  const focusedSegmentNode =
    scriveningsFolderId === null
      ? null
      : (nodes.find((node) => node.id === scriveningsFocusedId) ?? null);
  const scriveningsVisible =
    scriveningsFolderId !== null && selectedNode?.id === scriveningsFolderId;
  const inspectorNode =
    section !== "writing"
      ? null
      : scriveningsVisible
        ? focusedSegmentNode
        : editor.document !== null
          ? editorNode
          : null;
  // Scrivenings renders the folder's segments; an invalid segment is reported by ScriveningsPane.
  const scriveningsPlan = useMemo(() => {
    if (scriveningsFolderId === null) {
      return null;
    }
    try {
      return buildScriveningsPlan(nodes, scriveningsFolderId);
    } catch {
      return null;
    }
  }, [nodes, scriveningsFolderId]);
  const scriveningsSegments =
    scriveningsVisible && scriveningsPlan !== null
      ? scriveningsPlan.segments
      : null;
  const focusAvailable =
    section === "writing" &&
    (scriveningsVisible
      ? scriveningsSegments !== null && scriveningsSegments.length > 0
      : editorNode !== null && editor.document !== null);
  const focusWordCount =
    scriveningsSegments !== null
      ? scriveningsSegments.reduce(
          (total, segment) => total + countRichTextWords(segment.document),
          0,
        )
      : editor.document === null
        ? 0
        : countRichTextWords(editor.document);
  const focusMode = useFocusMode({
    available: focusAvailable,
    blockedByOverlay: project !== null && isSearchOpen,
    wordCount: focusWordCount,
    preferences: editorPreferences,
    onPreferencesChange: updateEditorPreferences,
  });
  const inspector = useInspectorMetadata({
    api: window.shakespeare,
    node: inspectorNode,
    onNodeUpdated: (updated) => {
      setNodes((current) =>
        current.map((node) => (node.id === updated.id ? updated : node)),
      );
    },
  });
  const selectedFolderChildCount =
    selectedNode?.kind === "folder"
      ? nodes.filter((node) => node.parentId === selectedNode.id).length
      : 0;
  const selectedFolderDescendantCount =
    selectedNode?.kind === "folder"
      ? countBinderDescendants(nodes, selectedNode.id)
      : 0;
  const selectedFolderDocumentCount =
    selectedNode?.kind === "folder"
      ? collectScriveningsDocuments(nodes, selectedNode.id).length
      : 0;

  useEffect(() => {
    let active = true;
    window.shakespeare
      .listProjects()
      .then((result) => {
        if (active) {
          setProjects(unwrapIpcResult(result));
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(getErrorMessage(error));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (
      selectedNodeId !== null &&
      !nodes.some((node) => node.id === selectedNodeId)
    ) {
      editorRef.current.discard();
      setSelectedNodeId(null);
      setScriveningsFolderId(null);
    }
  }, [nodes, selectedNodeId]);

  useEffect(() => {
    const element = dialogRef.current;
    if (element === null) {
      return;
    }

    if (dialog !== null && !element.open) {
      element.showModal();
      element
        .querySelector<HTMLElement>("[data-dialog-initial-focus]")
        ?.focus();
    } else if (dialog === null && element.open) {
      element.close();
    }
  }, [dialog]);

  useEffect(() => {
    function handleBeforeUnload(event: BeforeUnloadEvent): void {
      const editorFlushed = editorRef.current.flushForClose();
      const scriveningsFlushed =
        scriveningsRef.current?.flushForClose() ?? true;
      const inspectorFlushed = inspector.session.flushForClose();
      if (!editorFlushed || !scriveningsFlushed || !inspectorFlushed) {
        event.preventDefault();
        event.returnValue = "";
      }
    }

    function flushHiddenDocument(): void {
      if (document.visibilityState !== "hidden") {
        return;
      }
      void editorRef.current.flushPending();
      void scriveningsRef.current?.flush();
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("visibilitychange", flushHiddenDocument);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("visibilitychange", flushHiddenDocument);
    };
  }, [inspector.session]);

  useEffect(() => {
    function handleSaveShortcut(event: KeyboardEvent): void {
      const isSave =
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "s";
      if (!isSave) {
        return;
      }
      event.preventDefault();
      if (scriveningsFolderIdRef.current !== null) {
        void scriveningsRef.current?.saveExplicitly();
      } else {
        void editorRef.current.saveNow();
      }
    }

    window.addEventListener("keydown", handleSaveShortcut);
    return () => window.removeEventListener("keydown", handleSaveShortcut);
  }, []);

  useEffect(() => {
    function handleSearchShortcut(event: KeyboardEvent): void {
      const isSearch =
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "k";
      if (!isSearch || project === null) {
        return;
      }
      event.preventDefault();
      setIsSearchOpen(true);
    }

    window.addEventListener("keydown", handleSearchShortcut);
    return () => window.removeEventListener("keydown", handleSearchShortcut);
  }, [project]);

  useEffect(() => {
    if (project === null) {
      setIsSearchOpen(false);
    }
  }, [project]);

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSaving(true);
    try {
      const created = unwrapIpcResult(
        await window.shakespeare.createProject({
          name: projectName,
          mode: newProjectMode,
        }),
      );
      setProjects((current) => [created, ...current]);
      setProject(created);
      setNodes([]);
      setSelectedNodeId(null);
      setScriveningsFolderId(null);
      setSettingsMode(created.mode);
      setSection("writing");
      setCreateProjectOpen(false);
      setProjectName("");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function openProject(nextProject: Project) {
    setErrorMessage(null);
    setLoading(true);
    try {
      if (
        scriveningsFolderId !== null &&
        !(await (scriveningsRef.current?.flush() ?? Promise.resolve(true)))
      ) {
        return;
      }
      if (!(await editor.close())) {
        return;
      }

      const [loadedProject, loadedNodes] = await Promise.all([
        window.shakespeare.getProject(nextProject.id),
        window.shakespeare.listBinderNodes(nextProject.id),
      ]);
      const persistedProject = unwrapIpcResult(loadedProject);
      if (persistedProject === null) {
        throw new Error("No se encontró el proyecto seleccionado.");
      }
      const projectNodes = unwrapIpcResult(loadedNodes);
      const initialNode = getInitialDocument(projectNodes);
      setProject(persistedProject);
      setNodes(projectNodes);
      setSelectedNodeId(null);
      setScriveningsFolderId(null);
      setSettingsMode(persistedProject.mode);
      setIsNovelAssistantOpen(false);
      setIsCompilationOpen(false);
      setSettingsOpen(false);
      setSection("writing");

      if (initialNode !== undefined) {
        const opened = await editor.open(initialNode);
        setSelectedNodeId(opened ? initialNode.id : null);
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  async function returnToProjects() {
    setErrorMessage(null);
    if (
      scriveningsFolderId !== null &&
      !(await (scriveningsRef.current?.flush() ?? Promise.resolve(true)))
    ) {
      return;
    }
    if (!(await editor.close())) {
      return;
    }

    setProject(null);
    setNodes([]);
    setSelectedNodeId(null);
    setScriveningsFolderId(null);
    setSettingsOpen(false);
    setErrorMessage(null);
  }

  async function confirmModeChange() {
    if (project === null || dialog?.kind !== "mode-change") {
      return;
    }
    setErrorMessage(null);
    setSaving(true);
    try {
      const updated = unwrapIpcResult(
        await window.shakespeare.updateProject({
          projectId: project.id,
          mode: dialog.mode,
        }),
      );
      setProject(updated);
      setProjects((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setSettingsMode(updated.mode);
      setSection("writing");
      setDialog(null);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleSearchSelect(result: BinderSearchResult) {
    setIsSearchOpen(false);
    const node = nodes.find((candidate) => candidate.id === result.nodeId);
    if (node === undefined) {
      return;
    }

    await handleBinderSelection(node);
    if (isDocumentKind(node.kind)) {
      window.requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(".editor-area [contenteditable='true']")
          ?.focus();
      });
    }
  }

  async function handleBinderSelection(node: BinderNode | null) {
    if (scriveningsFolderId !== null && node?.id !== scriveningsFolderId) {
      const flushed = await (scriveningsRef.current?.flush() ??
        Promise.resolve(true));
      if (!flushed) {
        return;
      }
      setScriveningsFolderId(null);
    }

    if (
      node !== null &&
      scriveningsFolderId === node.id &&
      node.kind === "folder"
    ) {
      setSelectedNodeId(node.id);
      setSection("writing");
      return;
    }

    const nextDocument =
      node !== null && isDocumentKind(node.kind) ? node : null;
    if (
      editor.activeNodeId !== null &&
      !nodes.some((candidate) => candidate.id === editor.activeNodeId)
    ) {
      editor.discard();
    }

    if (!(await editor.open(nextDocument))) {
      return;
    }

    setSelectedNodeId(node?.id ?? null);
    if (node !== null) {
      setSection("writing");
    }
  }

  function handleNodesChange(nextNodes: BinderNode[]) {
    setNodes(nextNodes);
  }

  async function reloadBinderNodes() {
    if (project === null) {
      return;
    }
    const loaded = unwrapIpcResult(
      await window.shakespeare.listBinderNodes(project.id),
    );
    setNodes(loaded);
  }

  function handleEditorNodeUpdated(updated: BinderNode) {
    setNodes((current) =>
      current.map((node) => (node.id === updated.id ? updated : node)),
    );
  }

  async function openScrivenings() {
    if (selectedNode?.kind !== "folder") {
      return;
    }
    if (!(await editor.close())) {
      return;
    }
    setScriveningsFolderId(selectedNode.id);
  }

  async function changeSection(nextSection: WorkspaceSection) {
    if (nextSection !== "writing" && scriveningsFolderId !== null) {
      const flushed = await (scriveningsRef.current?.flush() ??
        Promise.resolve(true));
      if (!flushed) {
        return;
      }
    }
    setSection(nextSection);
  }

  async function closeScrivenings() {
    const flushed = await (scriveningsRef.current?.flush() ??
      Promise.resolve(true));
    if (!flushed) {
      return;
    }
    setScriveningsFolderId(null);
  }

  const inspectorElement =
    !focusMode.active &&
    inspectorOpen &&
    inspectorNode !== null &&
    inspector.snapshot.nodeId === inspectorNode.id ? (
      <InspectorPanel
        narrow={narrowViewport}
        node={inspectorNode}
        onClose={() => setInspectorOpen(false)}
        onMetadataChange={(patch) => inspector.session.updateDraft(patch)}
        onNotesChange={(document) => inspector.session.updateNotes(document)}
        onRetry={() => void inspector.session.flush()}
        onSynopsisChange={(synopsis) =>
          inspector.session.updateDraft({ synopsis })
        }
        onWidthChange={setInspectorWidth}
        snapshot={inspector.snapshot}
        snapshots={
          scriveningsFolderId !== null ? (
            <p className="inspector-muted">
              Los snapshots se restauran desde un documento abierto. Sal de
              Scrivenings para gestionar sus versiones.
            </p>
          ) : (
            <SnapshotsPanel
              api={window.shakespeare}
              key={inspectorNode.id}
              nodeId={inspectorNode.id}
              onRestore={(snapshotId) => editor.restoreSnapshot(snapshotId)}
              revision={editor.snapshotRevision}
              snapshotError={editor.snapshotError}
            />
          )
        }
        width={inspectorWidth}
        zoom={editorPreferences.zoom}
      />
    ) : null;

  const fictionSections: {
    id: Exclude<WorkspaceSection, "writing">;
    label: string;
  }[] = [
    { id: "characters", label: "Personajes" },
    { id: "places", label: "Lugares" },
    { id: "plot", label: "Trama" },
  ];

  return (
    <main
      className={
        project === null
          ? "app-shell app-shell--projects"
          : focusMode.active
            ? "app-shell app-shell--workspace app-shell--focus"
            : "app-shell app-shell--workspace"
      }
      data-focus-background={
        focusMode.active ? focusMode.preferences.focusBackground : undefined
      }
    >
      {errorMessage !== null && (
        <InlineAlert className="error-message" message={errorMessage} />
      )}

      <UpdateNotice />

      {project !== null && isSearchOpen && (
        <GlobalSearchOverlay
          api={window.shakespeare}
          onClose={() => setIsSearchOpen(false)}
          onSelect={(result) => void handleSearchSelect(result)}
          projectId={project.id}
        />
      )}

      {project === null ? (
        <div className="projects-screen">
          <aside className="projects-sidebar" aria-label="Navegación">
            <h1 className="projects-brand brand-lockup">
              <BrandMark className="brand-mark" />
              Shakespeare
            </h1>
            <nav>
              <p aria-current="page" className="projects-nav-item">
                Proyectos
              </p>
            </nav>
          </aside>
          <section className="projects-home" aria-labelledby="projects-heading">
            <div className="section-heading">
              <div>
                <h2 id="projects-heading">Tus proyectos</h2>
                <p className="description">
                  Crea un espacio para escribir o vuelve a uno de tus proyectos.
                </p>
              </div>
              <div className="section-heading-actions">
                <ThemeSelect value={themePreference} onChange={changeTheme} />
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => setCreateProjectOpen((isOpen) => !isOpen)}
                >
                  {createProjectOpen ? "Cancelar" : "Crear un proyecto"}
                </button>
              </div>
            </div>

            {createProjectOpen && (
              <form className="project-form" onSubmit={createProject}>
                <label>
                  Nombre del proyecto
                  <input
                    autoFocus
                    maxLength={200}
                    required
                    value={projectName}
                    onChange={(event) => setProjectName(event.target.value)}
                  />
                </label>
                <label>
                  Modo de escritura
                  <select
                    value={newProjectMode}
                    onChange={(event) => {
                      if (isProjectMode(event.target.value)) {
                        setNewProjectMode(event.target.value);
                      }
                    }}
                  >
                    <option value="simple">Simple — escritura esencial</option>
                    <option value="fiction">
                      Ficción — escritura y organización de historias
                    </option>
                  </select>
                </label>
                <button
                  className="primary-button"
                  disabled={saving}
                  type="submit"
                >
                  {saving ? "Creando…" : "Crear proyecto"}
                </button>
              </form>
            )}

            {loading ? (
              <p role="status">Cargando proyectos…</p>
            ) : projects.length > 0 ? (
              <ul className="project-list">
                {sortProjectsByRecent(projects).map((item, index) => (
                  <li
                    className={
                      index === 0
                        ? "project-card project-card--featured"
                        : "project-card"
                    }
                    key={item.id}
                  >
                    <span aria-hidden="true" className="project-cover">
                      {item.name.charAt(0).toLocaleUpperCase("es")}
                    </span>
                    <div className="project-card-info">
                      <h3>{item.name}</h3>
                      <p className="project-card-meta">
                        <span className="mode-badge">
                          {MODE_LABELS[item.mode]}
                        </span>
                        <span>
                          Modificado{" "}
                          {new Date(item.updatedAt).toLocaleDateString("es", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </p>
                    </div>
                    <button
                      aria-label={`Abrir ${item.name}`}
                      className="secondary-button"
                      disabled={loading}
                      type="button"
                      onClick={() => void openProject(item)}
                    >
                      Abrir
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              !createProjectOpen &&
              errorMessage === null && (
                <p className="empty-state">
                  Todavía no tienes proyectos. Crea uno para empezar a escribir.
                </p>
              )
            )}
          </section>
        </div>
      ) : (
        <section className="workspace" aria-label={`Proyecto ${project.name}`}>
          <div className="workspace-toolbar">
            <button
              className="text-button"
              type="button"
              onClick={() => void returnToProjects()}
            >
              ← Todos los proyectos
            </button>
            <div className="toolbar-actions">
              <button
                className="secondary-button"
                onClick={() => setIsSearchOpen(true)}
                title="Búsqueda global (Ctrl/Cmd+K)"
                type="button"
              >
                Buscar
              </button>
              <button
                className="secondary-button"
                type="button"
                onClick={() => setIsCompilationOpen(true)}
              >
                Compilar
              </button>
              <div className="toolbar-menu">
                <button
                  aria-controls="workspace-more-actions"
                  aria-expanded={moreActionsOpen}
                  className="secondary-button"
                  onClick={() => setMoreActionsOpen((isOpen) => !isOpen)}
                  type="button"
                >
                  Más acciones
                </button>
                {moreActionsOpen && (
                  <div
                    aria-label="Más acciones"
                    className="toolbar-menu-panel"
                    id="workspace-more-actions"
                    role="group"
                  >
                    {inspectorNode !== null && section === "writing" && (
                      <button
                        aria-pressed={inspectorOpen}
                        className="secondary-button"
                        onClick={() => setInspectorOpen((open) => !open)}
                        type="button"
                      >
                        Inspector
                      </button>
                    )}
                    {project.mode === "fiction" && (
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => {
                          setMoreActionsOpen(false);
                          setIsNovelAssistantOpen(true);
                        }}
                      >
                        Abrir asistente
                      </button>
                    )}
                    <button
                      className="secondary-button"
                      type="button"
                      aria-expanded={settingsOpen}
                      onClick={() => {
                        setMoreActionsOpen(false);
                        setSettingsOpen((isOpen) => !isOpen);
                      }}
                    >
                      Ajustes
                    </button>
                    <ThemeSelect
                      value={themePreference}
                      onChange={changeTheme}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {settingsOpen && (
            <section
              className="settings-panel"
              aria-labelledby="settings-heading"
            >
              <div>
                <h2 id="settings-heading">Ajustes del proyecto</h2>
                <p>Cambiar el modo conserva tus nodos, escenas y contenido.</p>
              </div>
              <label>
                Modo de escritura
                <select
                  value={settingsMode}
                  onChange={(event) =>
                    setSettingsMode(event.target.value as ProjectMode)
                  }
                >
                  <option value="simple">Simple</option>
                  <option value="fiction">Ficción</option>
                </select>
              </label>
              <button
                className="primary-button"
                disabled={saving || settingsMode === project.mode}
                type="button"
                onClick={() =>
                  setDialog({ kind: "mode-change", mode: settingsMode })
                }
              >
                Cambiar modo
              </button>
            </section>
          )}

          <ResizableSplitPane
            label="Ajustar el ancho del Binder"
            primary={
              <aside aria-label="Panel del proyecto" className="sidebar">
                <div className="sidebar-project">
                  <p className="sidebar-brand brand-lockup">
                    <BrandMark className="brand-mark" />
                    Shakespeare
                  </p>
                  <p className="sidebar-project-name">
                    <span className="sidebar-project-label">Proyecto:</span>{" "}
                    {project.name}
                  </p>
                  <span className="mode-badge">
                    {MODE_LABELS[project.mode]}
                  </span>
                </div>
                <nav
                  className="section-nav"
                  aria-label="Secciones del proyecto"
                >
                  <button
                    aria-current={section === "writing" ? "page" : undefined}
                    className={
                      section === "writing" ? "nav-item is-active" : "nav-item"
                    }
                    type="button"
                    onClick={() => void changeSection("writing")}
                  >
                    Escritura
                  </button>
                  <button
                    aria-current={section === "outliner" ? "page" : undefined}
                    className={
                      section === "outliner" ? "nav-item is-active" : "nav-item"
                    }
                    type="button"
                    onClick={() => void changeSection("outliner")}
                  >
                    Esquema
                  </button>
                  {project.mode === "fiction" &&
                    fictionSections.map((item) => (
                      <button
                        aria-current={section === item.id ? "page" : undefined}
                        className={
                          section === item.id
                            ? "nav-item is-active"
                            : "nav-item"
                        }
                        key={item.id}
                        type="button"
                        onClick={() => void changeSection(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                </nav>

                <BinderPanel
                  api={window.shakespeare}
                  key={project.id}
                  nodes={nodes}
                  onNodesChange={handleNodesChange}
                  onSelectionChange={(node) => {
                    void handleBinderSelection(node);
                  }}
                  projectId={project.id}
                  projectMode={project.mode}
                  selectedNodeId={selectedNodeId}
                />
              </aside>
            }
            primaryId="binder-panel"
            secondary={
              <div className="editor-workspace">
                <div className="editor-area">
                  {section === "writing" ? (
                    selectedNode?.kind === "folder" ? (
                      scriveningsFolderId === selectedNode.id ? (
                        <>
                          {focusMode.active && (
                            <FocusModeBar
                              cancelExit={focusMode.cancelExit}
                              confirmExit={focusMode.confirmExit}
                              exitPending={focusMode.exitPending}
                              preferences={focusMode.preferences}
                              progress={focusMode.progress}
                              requestExit={focusMode.requestExit}
                              sessionWords={focusMode.sessionWords}
                              updatePreferences={focusMode.updatePreferences}
                            />
                          )}
                          <ScriveningsPane
                            api={window.shakespeare}
                            focusedNodeId={scriveningsFocusedId}
                            folder={selectedNode}
                            nodes={nodes}
                            onClose={() => void closeScrivenings()}
                            onExplicitSave={(nodeIds) =>
                              editor.recordExplicitSnapshots(nodeIds)
                            }
                            onFocusSegment={setScriveningsFocusedId}
                            onNodeUpdated={handleEditorNodeUpdated}
                            onToggleToolbar={() =>
                              updateEditorPreferences({
                                toolbarVisible:
                                  !editorPreferences.toolbarVisible,
                              })
                            }
                            ref={scriveningsRef}
                            toolbarVisible={editorPreferences.toolbarVisible}
                            zoom={editorPreferences.zoom}
                          />
                        </>
                      ) : (
                        <section
                          aria-labelledby="folder-overview-title"
                          className="folder-overview"
                        >
                          <p className="eyebrow">Carpeta</p>
                          <h2 id="folder-overview-title">
                            {selectedNode.title}
                          </h2>
                          <p className="folder-overview-intro">
                            Esta carpeta organiza el Binder y no se edita como
                            un documento. Selecciona una escena, un documento o
                            un elemento de investigación para abrirlo en el
                            editor.
                          </p>
                          <dl className="folder-stats">
                            <div>
                              <dt>Elementos directos</dt>
                              <dd>{selectedFolderChildCount}</dd>
                            </div>
                            <div>
                              <dt>Descendientes</dt>
                              <dd>{selectedFolderDescendantCount}</dd>
                            </div>
                            <div>
                              <dt>Documentos en Scrivenings</dt>
                              <dd>{selectedFolderDocumentCount}</dd>
                            </div>
                          </dl>
                          <div className="folder-overview-actions">
                            <button
                              className="primary-button"
                              disabled={selectedFolderDocumentCount === 0}
                              onClick={() => void openScrivenings()}
                              type="button"
                            >
                              Abrir Scrivenings
                            </button>
                            <p className="description">
                              Lee y edita juntos los documentos de esta carpeta.
                              Cada cambio se guarda en su documento original.
                            </p>
                          </div>
                          <CorkboardView
                            api={window.shakespeare}
                            folder={selectedNode}
                            key={selectedNode.id}
                            nodes={nodes}
                            onNodesChange={handleNodesChange}
                            onOpenNode={(node) =>
                              void handleBinderSelection(node)
                            }
                            projectId={project.id}
                          />
                        </section>
                      )
                    ) : editorNode !== null && editor.document !== null ? (
                      <EditorPanel
                        autosave={editor.autosave}
                        document={editor.document}
                        focusMode={focusMode}
                        initialCursor={editor.getCursor(editorNode.id)}
                        key={editorNode.id}
                        node={editorNode}
                        onChange={editor.update}
                        onContentError={editor.reportContentError}
                        onCursorChange={(cursor) =>
                          editor.setCursor(editorNode.id, cursor)
                        }
                        onRetry={() => void editor.retry()}
                        onSaveNow={() => void editor.saveNow()}
                        onToggleToolbar={() =>
                          updateEditorPreferences({
                            toolbarVisible: !editorPreferences.toolbarVisible,
                          })
                        }
                        onZoomChange={(zoom) =>
                          updateEditorPreferences({ zoom })
                        }
                        toolbarVisible={editorPreferences.toolbarVisible}
                        workspaceError={editor.contentError}
                        zoom={editorPreferences.zoom}
                      />
                    ) : (
                      <>
                        {editor.contentError !== null && (
                          <InlineAlert
                            className="error-message"
                            message={editor.contentError}
                          />
                        )}
                        <div className="empty-editor">
                          <h2>Tu manuscrito empieza aquí</h2>
                          <p>
                            Crea una carpeta, una escena o un documento desde el
                            Binder para comenzar a escribir.
                          </p>
                        </div>
                      </>
                    )
                  ) : section === "outliner" ? (
                    <OutlinerView
                      api={window.shakespeare}
                      nodes={nodes}
                      onNodesChange={handleNodesChange}
                      onOpenNode={(node) => {
                        setSection("writing");
                        void handleBinderSelection(node);
                      }}
                      projectId={project.id}
                      widthStore={outlinerWidthStore}
                    />
                  ) : (
                    <FictionPanel
                      key={section}
                      api={window.shakespeare}
                      nodes={nodes}
                      onNodesChange={handleNodesChange}
                      projectId={project.id}
                      section={section}
                    />
                  )}
                </div>
                {inspectorElement}
              </div>
            }
          />
        </section>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby="confirmation-title"
        onCancel={(event) => {
          event.preventDefault();
          setDialog(null);
        }}
      >
        {dialog?.kind === "mode-change" ? (
          <div className="dialog-content">
            <h2 id="confirmation-title">¿Cambiar el modo de escritura?</h2>
            <p>
              El proyecto cambiará al modo {MODE_LABELS[dialog.mode]}. Tus
              nodos, escenas y todo su contenido se conservarán.
            </p>
            <div className="dialog-actions">
              <button
                className="secondary-button"
                data-dialog-initial-focus
                disabled={saving}
                type="button"
                onClick={() => setDialog(null)}
              >
                Cancelar
              </button>
              <button
                className="primary-button"
                disabled={saving}
                type="button"
                onClick={() => void confirmModeChange()}
              >
                {saving ? "Cambiando…" : "Confirmar cambio"}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
      {project !== null &&
        project.mode === "fiction" &&
        isNovelAssistantOpen && (
          <NovelAssistantDialog
            key={project.id}
            project={project}
            onBinderChanged={reloadBinderNodes}
            onClose={() => setIsNovelAssistantOpen(false)}
          />
        )}
      {project !== null && isCompilationOpen && (
        <CompilationDialog
          key={project.id}
          project={project}
          nodes={nodes}
          onClose={() => setIsCompilationOpen(false)}
        />
      )}
    </main>
  );
}
