import { ApplicationError } from "@shakespeare/domain";
import {
  UpdateStatusSchema,
  UpdaterVersionInfoSchema,
  type UpdateStatus,
} from "@shakespeare/shared";
import {
  UPDATE_ERROR,
  reduceUpdateStatus,
  type UpdaterEvent,
} from "./update-state.js";

/** Subset of electron-updater's `autoUpdater` used by the service. */
export interface UpdaterPort {
  checkForUpdates(): Promise<unknown>;
  downloadUpdate(): Promise<unknown>;
  quitAndInstall(): void;
}

export interface UpdateServiceOptions {
  updater: UpdaterPort;
  currentVersion: string;
  /** False outside packaged builds, where the updater must not run. */
  supported: boolean;
  onStatusChange(status: UpdateStatus): void;
  onError(event: string, error: unknown): void;
  /** Defers the quit so the IPC response can be delivered first. */
  scheduleInstall?: (run: () => void) => void;
}

export class UpdateService {
  private status: UpdateStatus;

  constructor(private readonly options: UpdateServiceOptions) {
    this.status = UpdateStatusSchema.parse({
      state: options.supported ? "idle" : "unsupported",
      currentVersion: options.currentVersion,
      availableVersion: null,
      downloadProgress: null,
      error: null,
    });
  }

  getStatus(): UpdateStatus {
    return this.status;
  }

  /**
   * Runs the background check. Never throws: a network failure is logged and
   * leaves the app idle, so startup is never blocked.
   */
  async checkOnStartup(): Promise<void> {
    if (this.status.state === "unsupported") {
      return;
    }
    this.dispatch({ type: "checking" });
    try {
      await this.options.updater.checkForUpdates();
    } catch (error) {
      this.options.onError("update.check_failed", error);
      this.dispatch({ type: "error", error: UPDATE_ERROR });
    }
  }

  /** Reports an `update-available` payload from electron-updater after validating it. */
  reportAvailable(info: unknown): void {
    const version = this.parseVersion(info, "update.invalid_available_payload");
    if (version !== null) {
      this.dispatch({ type: "available", version });
    }
  }

  /** Reports an `update-downloaded` payload from electron-updater after validating it. */
  reportDownloaded(info: unknown): void {
    const version = this.parseVersion(
      info,
      "update.invalid_downloaded_payload",
    );
    if (version !== null) {
      this.dispatch({ type: "downloaded", version });
    }
  }

  /** Reports the remaining updater events that carry no payload to validate. */
  report(
    event: Exclude<UpdaterEvent, { type: "available" | "downloaded" }>,
  ): void {
    if (event.type === "error") {
      this.options.onError("update.error", event.error);
    }
    this.dispatch(event);
  }

  /**
   * Starts the download after explicit user action. Returns immediately; the
   * progress and completion arrive through `report*` events.
   */
  requestDownload(): UpdateStatus {
    if (this.status.state !== "available") {
      return this.status;
    }
    this.dispatch({ type: "progress", percent: 0 });
    void this.options.updater.downloadUpdate().catch((error: unknown) => {
      this.options.onError("update.download_failed", error);
      this.dispatch({ type: "error", error: UPDATE_ERROR });
    });
    return this.status;
  }

  /** Quits and installs a downloaded update. Only valid after explicit user action. */
  requestInstall(): void {
    if (this.status.state !== "downloaded") {
      throw new ApplicationError(
        "INVALID_OPERATION",
        "No hay ninguna actualización descargada.",
      );
    }
    const schedule =
      this.options.scheduleInstall ?? ((run) => setImmediate(run));
    schedule(() => this.options.updater.quitAndInstall());
  }

  private parseVersion(info: unknown, event: string): string | null {
    const parsed = UpdaterVersionInfoSchema.safeParse(info);
    if (!parsed.success) {
      this.options.onError(event, parsed.error);
      this.dispatch({ type: "error", error: UPDATE_ERROR });
      return null;
    }
    return parsed.data.version;
  }

  private dispatch(event: UpdaterEvent): void {
    const next = reduceUpdateStatus(this.status, event);
    if (next === this.status) {
      return;
    }
    this.status = UpdateStatusSchema.parse(next);
    this.options.onStatusChange(this.status);
  }
}
