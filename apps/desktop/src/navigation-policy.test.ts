import { describe, expect, it } from "vitest";
import {
  isAllowedExternalUrl,
  isSameRendererDocument,
} from "./navigation-policy.js";

describe("isAllowedExternalUrl", () => {
  it("accepts https URLs", () => {
    expect(isAllowedExternalUrl("https://example.com/docs?q=1")).toBe(true);
  });

  it.each([
    ["http://example.com"],
    ["file:///etc/passwd"],
    ["javascript:alert(1)"],
    ["shakespeare://open"],
    ["not a url"],
    [""],
  ])("rejects %s", (url) => {
    expect(isAllowedExternalUrl(url)).toBe(false);
  });
});

describe("isSameRendererDocument", () => {
  const devRenderer = "http://127.0.0.1:5173";
  const fileRenderer = "file:///app/dist/renderer/index.html";

  it("keeps dev server routes inside the window", () => {
    expect(
      isSameRendererDocument("http://127.0.0.1:5173/outliner?x=1", devRenderer),
    ).toBe(true);
  });

  it("rejects other origins, including the same host on another port", () => {
    expect(isSameRendererDocument("http://127.0.0.1:9999/", devRenderer)).toBe(
      false,
    );
    expect(isSameRendererDocument("https://example.com/", devRenderer)).toBe(
      false,
    );
  });

  it("keeps the packaged renderer file inside the window", () => {
    expect(
      isSameRendererDocument(
        "file:///app/dist/renderer/index.html#scene-1",
        fileRenderer,
      ),
    ).toBe(true);
  });

  it("rejects other local files and remote URLs for a file renderer", () => {
    expect(
      isSameRendererDocument("file:///app/dist/other.html", fileRenderer),
    ).toBe(false);
    expect(isSameRendererDocument("https://example.com/", fileRenderer)).toBe(
      false,
    );
  });
});
