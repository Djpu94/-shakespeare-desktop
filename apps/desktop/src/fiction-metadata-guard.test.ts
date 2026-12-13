import { ApplicationError } from "@shakespeare/domain";
import { describe, expect, it } from "vitest";
import { assertFictionMetadata } from "./fiction-metadata-guard.js";

const ANA = "00000000-0000-4000-8000-000000000001";
const MISSING = "00000000-0000-4000-8000-000000000003";

const projectNodes = [
  { id: ANA, kind: "character" as const, title: "Ana", metadata: {} },
];

describe("assertFictionMetadata", () => {
  it("rejects a plot that links a missing node with a stable business code", () => {
    let thrown: unknown;
    try {
      assertFictionMetadata(
        "plot",
        { characterIds: [ANA, MISSING] },
        () => projectNodes,
      );
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ApplicationError);
    expect((thrown as ApplicationError).code).toBe("NOT_FOUND");
  });

  it("accepts a plot whose links exist in the project", () => {
    expect(() =>
      assertFictionMetadata(
        "plot",
        { characterIds: [ANA] },
        () => projectNodes,
      ),
    ).not.toThrow();
  });
});
