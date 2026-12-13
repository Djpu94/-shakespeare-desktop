import { BrowserWindow } from "electron";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Prints the compiled manuscript HTML to PDF in a hidden, sandboxed window with
 * scripts disabled. The HTML goes through a temp file because data URLs can exceed
 * Chromium's URL length limit on large manuscripts.
 */
export async function renderPdfFromHtml(html: string): Promise<Buffer> {
  const directory = await mkdtemp(join(tmpdir(), "shakespeare-pdf-"));
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      javascript: false,
    },
  });

  try {
    const htmlPath = join(directory, "manuscript.html");
    await writeFile(htmlPath, html, "utf8");
    await window.loadFile(htmlPath);
    const pdf = await window.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      pageSize: "A4",
    });
    return Buffer.from(pdf);
  } finally {
    window.destroy();
    await rm(directory, { recursive: true, force: true });
  }
}
