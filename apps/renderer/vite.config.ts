import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const CSP_META_PATTERN =
  /\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*\/>/;

/**
 * The dev server injects an inline React Refresh preamble that the strict CSP
 * in index.html would block, so the policy is only applied to production builds.
 */
const devWithoutCsp: Plugin = {
  name: "shakespeare-dev-without-csp",
  apply: "serve",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => html.replace(CSP_META_PATTERN, ""),
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), devWithoutCsp],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
});
