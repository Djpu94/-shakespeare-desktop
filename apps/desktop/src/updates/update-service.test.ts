import { describe, expect, it, vi } from "vitest";
import type { UpdateStatus } from "@shakespeare/shared";
import {
  UPDATE_ERROR,
  createUpdateStatus,
  reduceUpdateStatus,
} from "./update-state.js";
import { UpdateService, type UpdaterPort } from "./update-service.js";

function createUpdaterPort(overrides: Partial<UpdaterPort> = {}): UpdaterPort {
  return {
    checkForUpdates: vi.fn(async () => null),
    downloadUpdate: vi.fn(async () => undefined),
    quitAndInstall: vi.fn(),
    ...overrides,
  };
}

function createService(
  overrides: { updater?: UpdaterPort; supported?: boolean } = {},
) {
  const statuses: UpdateStatus[] = [];
  const errors: string[] = [];
  const updater = overrides.updater ?? createUpdaterPort();
  const service = new UpdateService({
    updater,
    currentVersion: "0.1.0",
    supported: overrides.supported ?? true,
    onStatusChange: (status) => statuses.push(status),
    onError: (event) => errors.push(event),
    scheduleInstall: (run) => run(),
  });
  return { service, updater, statuses, errors };
}

describe("reduceUpdateStatus", () => {
  it("ignores every event when updates are unsupported", () => {
    const status = createUpdateStatus("0.1.0", false);
    expect(
      reduceUpdateStatus(status, { type: "available", version: "0.2.0" }),
    ).toBe(status);
  });

  it("clamps download progress to 0..100", () => {
    const status = {
      ...createUpdateStatus("0.1.0", true),
      state: "available" as const,
    };
    expect(
      reduceUpdateStatus(status, { type: "progress", percent: 140 })
        .downloadProgress,
    ).toBe(100);
    expect(
      reduceUpdateStatus(status, { type: "progress", percent: -5 })
        .downloadProgress,
    ).toBe(0);
  });

  it("does not downgrade a downloaded update when a later check reports nothing new", () => {
    const downloaded = reduceUpdateStatus(createUpdateStatus("0.1.0", true), {
      type: "downloaded",
      version: "0.2.0",
    });
    expect(reduceUpdateStatus(downloaded, { type: "not-available" })).toBe(
      downloaded,
    );
  });

  it("returns to idle when a background check fails", () => {
    const checking = reduceUpdateStatus(createUpdateStatus("0.1.0", true), {
      type: "checking",
    });
    const next = reduceUpdateStatus(checking, {
      type: "error",
      error: UPDATE_ERROR,
    });
    expect(next.state).toBe("idle");
    expect(next.error).toBeNull();
  });

  it("shows the error when a download fails", () => {
    const downloading = reduceUpdateStatus(
      { ...createUpdateStatus("0.1.0", true), state: "available" },
      { type: "progress", percent: 10 },
    );
    const next = reduceUpdateStatus(downloading, {
      type: "error",
      error: UPDATE_ERROR,
    });
    expect(next.state).toBe("error");
    expect(next.error).toEqual(UPDATE_ERROR);
  });
});

describe("UpdateService", () => {
  it("never runs the startup check when updates are unsupported", async () => {
    const { service, updater } = createService({ supported: false });
    await service.checkOnStartup();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
    expect(service.getStatus().state).toBe("unsupported");
  });

  it("resolves without throwing when the network check fails", async () => {
    const updater = createUpdaterPort({
      checkForUpdates: vi.fn(async () => {
        throw new Error("getaddrinfo ENOTFOUND github.com");
      }),
    });
    const { service, errors } = createService({ updater });

    await expect(service.checkOnStartup()).resolves.toBeUndefined();
    expect(service.getStatus().state).toBe("idle");
    expect(errors).toEqual(["update.check_failed"]);
  });

  it("does not download until the user requests it", async () => {
    const { service, updater } = createService();
    service.reportAvailable({ version: "0.2.0" });

    expect(service.getStatus().state).toBe("available");
    expect(updater.downloadUpdate).not.toHaveBeenCalled();

    service.requestDownload();
    expect(updater.downloadUpdate).toHaveBeenCalledTimes(1);
  });

  it("logs an invalid updater payload and stays idle during a background check", () => {
    const { service, errors } = createService();
    service.reportAvailable({ releaseName: "missing version" });

    expect(service.getStatus().state).toBe("idle");
    expect(service.getStatus().error).toBeNull();
    expect(errors).toEqual(["update.invalid_available_payload"]);
  });

  it("refuses to install when no update has been downloaded", () => {
    const { service, updater } = createService();
    service.reportAvailable({ version: "0.2.0" });

    expect(() => service.requestInstall()).toThrow(
      "No hay ninguna actualización descargada.",
    );
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
  });

  it("installs only after the update has been downloaded", () => {
    const { service, updater } = createService();
    service.reportDownloaded({ version: "0.2.0" });

    service.requestInstall();
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1);
  });
});
