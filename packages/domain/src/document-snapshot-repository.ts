import type {
  BinderNode,
  CreateAutomaticDocumentSnapshotInput,
  CreateManualDocumentSnapshotInput,
  DocumentSnapshot,
  DocumentSnapshotDetail,
} from "@shakespeare/shared";

export interface DocumentSnapshotRepository {
  createManual(input: CreateManualDocumentSnapshotInput): DocumentSnapshot;
  createAutomatic(
    input: CreateAutomaticDocumentSnapshotInput,
  ): DocumentSnapshot | null;
  list(nodeId: string): DocumentSnapshot[];
  get(snapshotId: string): DocumentSnapshotDetail;
  restore(snapshotId: string): BinderNode;
}
