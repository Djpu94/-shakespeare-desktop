import { describe, expect, it } from "vitest";
import {
  UpdaterVersionInfoSchema,
  UpdateStatusSchema,
} from "./update.schema.js";

const validStatus = {
  state: "available",
  currentVersion: "0.1.0",
  availableVersion: "0.2.0",
  downloadProgress: null,
  error: null,
};

describe("UpdateStatusSchema", () => {
  it("accepts a well-formed status", () => {
    expect(UpdateStatusSchema.parse(validStatus)).toEqual(validStatus);
  });

  it("rejects unknown states", () => {
    expect(
      UpdateStatusSchema.safeParse({ ...validStatus, state: "installing" })
        .success,
    ).toBe(false);
  });

  it("rejects download progress outside 0-100", () => {
    expect(
      UpdateStatusSchema.safeParse({
        ...validStatus,
        state: "downloading",
        downloadProgress: 101,
      }).success,
    ).toBe(false);
  });

  it("rejects extra fields so renderer payloads stay minimal", () => {
    expect(
      UpdateStatusSchema.safeParse({ ...validStatus, token: "secret" }).success,
    ).toBe(false);
  });
});

describe("UpdaterVersionInfoSchema", () => {
  it("requires a non-empty version", () => {
    expect(UpdaterVersionInfoSchema.safeParse({ version: "" }).success).toBe(
      false,
    );
    expect(UpdaterVersionInfoSchema.safeParse({}).success).toBe(false);
  });

  it("accepts extra updater fields without exposing them", () => {
    const parsed = UpdaterVersionInfoSchema.parse({
      version: "0.2.0",
      releaseNotes: "notes",
    });
    expect(parsed.version).toBe("0.2.0");
  });
});
