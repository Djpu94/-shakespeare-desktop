import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import {
  type BinderNode,
  type CompilationProgress,
  type IPC_CHANNELS,
  type IpcResult,
  type ShakespeareApi,
  type UpdateStatus,
} from "@shakespeare/shared";

const channels = {
  getAppHealth: "app:get-health",
  createProject: "project:create",
  getProject: "project:get",
  listProjects: "project:list",
  updateProject: "project:update",
  deleteProject: "project:delete",
  createBinderNode: "binder-node:create",
  listBinderNodes: "binder-node:list",
  updateBinderNode: "binder-node:update",
  deleteBinderNode: "binder-node:delete",
  moveBinderNode: "binder-node:move",
  flushBinderContent: "binder-node:flush-content",
  flushBinderMetadata: "binder-node:flush-metadata",
  createDocumentSnapshot: "document-snapshot:create",
  createAutomaticDocumentSnapshot: "document-snapshot:create-automatic",
  listDocumentSnapshots: "document-snapshot:list",
  getDocumentSnapshot: "document-snapshot:get",
  restoreDocumentSnapshot: "document-snapshot:restore",
  searchBinderNodes: "binder-node:search",
  getNovelAssistant: "novel-assistant:get",
  saveNovelAssistant: "novel-assistant:save",
  previewNovelStructure: "novel-assistant:preview",
  generateNovelStructure: "novel-assistant:generate",
  previewCompilation: "compilation:preview",
  exportCompilation: "compilation:export",
  compilationProgress: "compilation:progress",
  getUpdateStatus: "update:get-status",
  downloadUpdate: "update:download",
  installUpdate: "update:install",
  updateStatus: "update:status",
} satisfies typeof IPC_CHANNELS;

function invoke<Response>(
  channel: string,
  input: unknown,
): Promise<IpcResult<Response>> {
  return ipcRenderer.invoke(channel, input) as Promise<IpcResult<Response>>;
}

const shakespeareApi: ShakespeareApi = {
  getAppHealth: () => invoke(channels.getAppHealth, {}),
  createProject: (input) => invoke(channels.createProject, input),
  getProject: (projectId) => invoke(channels.getProject, { projectId }),
  listProjects: () => invoke(channels.listProjects, {}),
  updateProject: (input) => invoke(channels.updateProject, input),
  deleteProject: (projectId) => invoke(channels.deleteProject, { projectId }),
  createBinderNode: (input) => invoke(channels.createBinderNode, input),
  listBinderNodes: (projectId) =>
    invoke(channels.listBinderNodes, { projectId }),
  updateBinderNode: (input) => invoke(channels.updateBinderNode, input),
  deleteBinderNode: (nodeId) => invoke(channels.deleteBinderNode, { nodeId }),
  moveBinderNode: (input) => invoke(channels.moveBinderNode, input),
  flushBinderContent: (input) =>
    ipcRenderer.sendSync(
      channels.flushBinderContent,
      input,
    ) as IpcResult<BinderNode>,
  flushBinderMetadata: (input) =>
    ipcRenderer.sendSync(
      channels.flushBinderMetadata,
      input,
    ) as IpcResult<BinderNode>,
  createDocumentSnapshot: (input) =>
    invoke(channels.createDocumentSnapshot, input),
  createAutomaticDocumentSnapshot: (input) =>
    invoke(channels.createAutomaticDocumentSnapshot, input),
  listDocumentSnapshots: (nodeId) =>
    invoke(channels.listDocumentSnapshots, { nodeId }),
  getDocumentSnapshot: (snapshotId) =>
    invoke(channels.getDocumentSnapshot, { snapshotId }),
  restoreDocumentSnapshot: (snapshotId) =>
    invoke(channels.restoreDocumentSnapshot, { snapshotId }),
  searchBinderNodes: (input) => invoke(channels.searchBinderNodes, input),
  getNovelAssistant: (projectId) =>
    invoke(channels.getNovelAssistant, { projectId }),
  saveNovelAssistant: (input) => invoke(channels.saveNovelAssistant, input),
  previewNovelStructure: (answers) =>
    invoke(channels.previewNovelStructure, { answers }),
  generateNovelStructure: (input) =>
    invoke(channels.generateNovelStructure, input),
  previewCompilation: (input) => invoke(channels.previewCompilation, input),
  exportCompilation: (input) => invoke(channels.exportCompilation, input),
  onCompilationProgress: (listener) => {
    const handler = (_event: IpcRendererEvent, progress: CompilationProgress) =>
      listener(progress);
    ipcRenderer.on(channels.compilationProgress, handler);
    return () => {
      ipcRenderer.removeListener(channels.compilationProgress, handler);
    };
  },
  getUpdateStatus: () => invoke(channels.getUpdateStatus, {}),
  downloadUpdate: () => invoke(channels.downloadUpdate, {}),
  installUpdate: () => invoke(channels.installUpdate, {}),
  onUpdateStatus: (listener) => {
    const handler = (_event: IpcRendererEvent, status: UpdateStatus) =>
      listener(status);
    ipcRenderer.on(channels.updateStatus, handler);
    return () => {
      ipcRenderer.removeListener(channels.updateStatus, handler);
    };
  },
};

contextBridge.exposeInMainWorld("shakespeare", shakespeareApi);
