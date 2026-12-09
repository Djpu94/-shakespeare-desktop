import type { BinderNodeKind } from "@shakespeare/shared";
import { describe, expect, it } from "vitest";
import {
  buildNarrativeOutline,
  findMissingFictionLinks,
  listCharactersAtLocation,
  listFictionEntries,
  listPlotsLinkingCharacter,
  type FictionLinkNode,
  type FictionNode,
} from "./fiction-structure.js";

const ANA = "00000000-0000-4000-8000-000000000001";
const BAR = "00000000-0000-4000-8000-000000000002";
const MISSING = "00000000-0000-4000-8000-000000000003";

function linkNode(
  id: string,
  kind: BinderNodeKind,
  title: string,
  metadata: FictionLinkNode["metadata"] = {},
): FictionLinkNode {
  return { id, kind, title, metadata };
}

function node(
  id: string,
  kind: BinderNodeKind,
  title: string,
  parentId: string | null = null,
  position = 0,
): FictionNode {
  return { id, kind, title, parentId, position };
}

describe("fiction entries", () => {
  const nodes: FictionNode[] = [
    node("c2", "character", "Yago"),
    node("l1", "location", "Venecia"),
    node("c1", "character", "Desdémona"),
    node("p1", "plot", "Conflicto"),
    node("s1", "scene", "Escena"),
  ];

  it("lists only the requested kind, ordered by title", () => {
    expect(
      listFictionEntries(nodes, "character").map((item) => item.id),
    ).toEqual(["c1", "c2"]);
    expect(
      listFictionEntries(nodes, "location").map((item) => item.id),
    ).toEqual(["l1"]);
    expect(listFictionEntries(nodes, "plot").map((item) => item.id)).toEqual([
      "p1",
    ]);
  });
});

describe("plot links", () => {
  const nodes: FictionLinkNode[] = [
    linkNode(ANA, "character", "Ana"),
    linkNode(BAR, "character", "Bruno"),
    linkNode("v1", "location", "Venecia"),
    linkNode("p1", "plot", "Boda", {
      characterIds: [ANA],
      locationIds: ["v1"],
    }),
    linkNode("p2", "plot", "Huida", { characterIds: [ANA, BAR] }),
  ];

  it("lists the plot notes where a character appears", () => {
    expect(listPlotsLinkingCharacter(nodes, ANA).map((item) => item.id)).toEqual(
      ["p1", "p2"],
    );
  });

  it("lists the characters present at a location through its plots", () => {
    expect(listCharactersAtLocation(nodes, "v1").map((item) => item.id)).toEqual(
      [ANA],
    );
  });

  it("reports link ids that do not point to a node of the expected kind", () => {
    expect(
      findMissingFictionLinks(
        { characterIds: [ANA, MISSING, "v1"], locationIds: [BAR, "v1"] },
        nodes,
      ),
    ).toEqual({
      characterIds: [MISSING, "v1"],
      locationIds: [BAR],
    });
  });
});

describe("narrative outline", () => {
  it("walks the manuscript tree in position order and skips research kinds", () => {
    const nodes: FictionNode[] = [
      node("act2", "folder", "Acto II", null, 1),
      node("act1", "folder", "Acto I", null, 0),
      node("scene1", "scene", "Apertura", "act1", 0),
      node("ch1", "folder", "Capítulo 1", "act1", 1),
      node("scene2", "scene", "Duelo", "ch1", 0),
      node("char", "character", "Otelo", null, 2),
      node("scene3", "scene", "Desenlace", "act2", 0),
    ];

    expect(buildNarrativeOutline(nodes)).toEqual([
      { id: "act1", title: "Acto I", kind: "folder", depth: 0 },
      { id: "scene1", title: "Apertura", kind: "scene", depth: 1 },
      { id: "ch1", title: "Capítulo 1", kind: "folder", depth: 1 },
      { id: "scene2", title: "Duelo", kind: "scene", depth: 2 },
      { id: "act2", title: "Acto II", kind: "folder", depth: 0 },
      { id: "scene3", title: "Desenlace", kind: "scene", depth: 1 },
    ]);
  });
});
