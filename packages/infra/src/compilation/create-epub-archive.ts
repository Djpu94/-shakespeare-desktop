import JSZip from "jszip";
import type { EpubFile } from "@shakespeare/domain";

/**
 * Packs EPUB files into a ZIP container. `mimetype` must be the first entry and
 * stored without compression so that readers can identify the file.
 */
export async function createEpubArchive(
  files: readonly EpubFile[],
): Promise<Buffer> {
  const zip = new JSZip();
  for (const file of files) {
    const stored = file.path === "mimetype";
    zip.file(file.path, file.content, {
      compression: stored ? "STORE" : "DEFLATE",
    });
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
