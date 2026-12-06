import { useCallback, useEffect, useState } from "react";
import {
  CreateManualDocumentSnapshotSchema,
  type DocumentSnapshot,
  type DocumentSnapshotDetail,
  type ShakespeareApi,
} from "@shakespeare/shared";
import { unwrapIpcResult } from "../../lib/ipc-result.js";

export type SnapshotApi = Pick<
  ShakespeareApi,
  "createDocumentSnapshot" | "listDocumentSnapshots" | "getDocumentSnapshot"
>;

export type SnapshotListStatus = "loading" | "ready" | "error";

export interface UseDocumentSnapshotsOptions {
  api: SnapshotApi;
  nodeId: string;
  /** Bumped by the editor after automatic snapshots or restores. */
  revision: number;
}

export interface DocumentSnapshots {
  status: SnapshotListStatus;
  snapshots: DocumentSnapshot[];
  errorMessage: string | null;
  createManual(name: string): Promise<boolean>;
  loadDetail(snapshotId: string): Promise<DocumentSnapshotDetail | null>;
}

const LOAD_ERROR = "No se pudieron cargar los snapshots.";
const CREATE_ERROR = "No se pudo crear el snapshot. Inténtalo de nuevo.";
const PREVIEW_ERROR = "No se pudo abrir la vista previa del snapshot.";
const NAME_ERROR = "El nombre debe tener entre 1 y 200 caracteres.";

export function useDocumentSnapshots({
  api,
  nodeId,
  revision,
}: UseDocumentSnapshotsOptions): DocumentSnapshots {
  const [status, setStatus] = useState<SnapshotListStatus>("loading");
  const [snapshots, setSnapshots] = useState<DocumentSnapshot[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setStatus("loading");
    api
      .listDocumentSnapshots(nodeId)
      .then((result) => {
        if (!active) {
          return;
        }
        setSnapshots(unwrapIpcResult(result));
        setErrorMessage(null);
        setStatus("ready");
      })
      .catch(() => {
        if (active) {
          setErrorMessage(LOAD_ERROR);
          setStatus("error");
        }
      });
    return () => {
      active = false;
    };
  }, [api, nodeId, revision, reloadKey]);

  const createManual = useCallback(
    async (name: string): Promise<boolean> => {
      const parsed = CreateManualDocumentSnapshotSchema.safeParse({
        nodeId,
        name,
      });
      if (!parsed.success) {
        setErrorMessage(NAME_ERROR);
        return false;
      }
      try {
        unwrapIpcResult(await api.createDocumentSnapshot(parsed.data));
        setErrorMessage(null);
        setReloadKey((key) => key + 1);
        return true;
      } catch {
        setErrorMessage(CREATE_ERROR);
        return false;
      }
    },
    [api, nodeId],
  );

  const loadDetail = useCallback(
    async (snapshotId: string): Promise<DocumentSnapshotDetail | null> => {
      try {
        const detail = unwrapIpcResult(
          await api.getDocumentSnapshot(snapshotId),
        );
        setErrorMessage(null);
        return detail;
      } catch {
        setErrorMessage(PREVIEW_ERROR);
        return null;
      }
    },
    [api],
  );

  return { status, snapshots, errorMessage, createManual, loadDetail };
}
