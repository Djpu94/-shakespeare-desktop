import { describe, expect, it } from "vitest";
import {
  MAX_FICTION_LINKS,
  MAX_FICTION_SHORT_TEXT_LENGTH,
  validateFictionFields,
} from "./index.js";

const ANA = "00000000-0000-4000-8000-000000000001";

describe("fiction field schemas", () => {
  it("accepts valid fields for each kind", () => {
    expect(
      validateFictionFields("character", { role: "Protagonista", age: "34" })
        .success,
    ).toBe(true);
    expect(
      validateFictionFields("location", {
        locationType: "city",
        era: "1600",
      }).success,
    ).toBe(true);
    expect(
      validateFictionFields("plot", {
        beatType: "twist",
        beatStatus: null,
        characterIds: [ANA],
      }).success,
    ).toBe(true);
  });

  it("keeps legacy entries with only synopsis and tags valid", () => {
    expect(
      validateFictionFields("character", {
        synopsis: "Una sinopsis antigua",
        tags: ["Héroe"],
      }).success,
    ).toBe(true);
  });

  it("rejects unknown enum values, oversized text, and malformed link ids", () => {
    expect(
      validateFictionFields("location", { locationType: "spaceship" }).success,
    ).toBe(false);
    expect(
      validateFictionFields("character", {
        role: "a".repeat(MAX_FICTION_SHORT_TEXT_LENGTH + 1),
      }).success,
    ).toBe(false);
    expect(
      validateFictionFields("plot", { characterIds: ["Ana"] }).success,
    ).toBe(false);
    expect(
      validateFictionFields("plot", {
        locationIds: Array.from({ length: MAX_FICTION_LINKS + 1 }, () => ANA),
      }).success,
    ).toBe(false);
  });
});
