/** Only https URLs may leave the app, and they open in the system browser. */
export function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    return new URL(rawUrl).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * True when `targetUrl` points at the renderer document the window loads.
 * `file:` renderers are compared by path (their origin is opaque); dev servers
 * are compared by origin so that any route served by Vite stays in the window.
 */
export function isSameRendererDocument(
  targetUrl: string,
  rendererUrl: string,
): boolean {
  let target: URL;
  let renderer: URL;
  try {
    target = new URL(targetUrl);
    renderer = new URL(rendererUrl);
  } catch {
    return false;
  }

  if (renderer.protocol === "file:") {
    return target.protocol === "file:" && target.pathname === renderer.pathname;
  }
  return target.origin === renderer.origin;
}
