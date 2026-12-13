import type { ApplicationError, UpdateStatus } from "@shakespeare/shared";

export type UpdaterEvent =
  | { type: "checking" }
  | { type: "available"; version: string }
  | { type: "not-available" }
  | { type: "progress"; percent: number }
  | { type: "downloaded"; version: string }
  | { type: "error"; error: ApplicationError };

export const UPDATE_ERROR: ApplicationError = {
  code: "UPDATE_FAILED",
  message: "No se pudo completar la actualización. Inténtalo más tarde.",
};

export function createUpdateStatus(
  currentVersion: string,
  supported: boolean,
): UpdateStatus {
  return {
    state: supported ? "idle" : "unsupported",
    currentVersion,
    availableVersion: null,
    downloadProgress: null,
    error: null,
  };
}

/** Background checks fail silently; only failures during download are shown to the user. */
const BACKGROUND_STATES: ReadonlyArray<UpdateStatus["state"]> = [
  "checking",
  "idle",
  "not-available",
  "available",
];

export function reduceUpdateStatus(
  status: UpdateStatus,
  event: UpdaterEvent,
): UpdateStatus {
  if (status.state === "unsupported") {
    return status;
  }

  const inDownload =
    status.state === "downloading" || status.state === "downloaded";

  switch (event.type) {
    case "checking":
      if (inDownload) {
        return status;
      }
      return { ...status, state: "checking", error: null };

    case "available":
      if (inDownload) {
        return status;
      }
      return {
        ...status,
        state: "available",
        availableVersion: event.version,
        downloadProgress: null,
        error: null,
      };

    case "not-available":
      if (inDownload) {
        return status;
      }
      return {
        ...status,
        state: "not-available",
        availableVersion: null,
        error: null,
      };

    case "progress":
      return {
        ...status,
        state: "downloading",
        downloadProgress: Math.min(100, Math.max(0, event.percent)),
        error: null,
      };

    case "downloaded":
      return {
        ...status,
        state: "downloaded",
        availableVersion: event.version,
        downloadProgress: 100,
        error: null,
      };

    case "error":
      if (BACKGROUND_STATES.includes(status.state)) {
        return {
          ...status,
          state: "idle",
          error: null,
          downloadProgress: null,
        };
      }
      return { ...status, state: "error", error: event.error };
  }
}
