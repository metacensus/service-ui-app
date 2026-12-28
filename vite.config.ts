import { displayScript } from "@metacensus/library-ui";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";

// Non-UTC, so a date rendered in UTC or the host's zone fails whatever zone CI runs in. Set here, before the
// workers start: a worker thread reads its zone once, so `test.env` would not reach it.
process.env.TZ = "America/Los_Angeles";

const contentTypes: Record<string, string> = {
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
};

// Every file under dir, as a path relative to it using forward slashes.
function listFiles(dir: string, rel = ""): string[] {
  return readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap(
    (entry) =>
      entry.isDirectory()
        ? listFiles(dir, `${rel}${entry.name}/`)
        : [`${rel}${entry.name}`],
  );
}

// library-ui's pdf-assets set and the pdfjs-dist it was copied from. pdf.js
// refuses a worker of another version, so the app's pdfjs-dist must be that one.
const libraryRequire = createRequire(import.meta.url);
const pdfAssetsRoot = path.dirname(
  libraryRequire.resolve(
    "@metacensus/library-ui/pdf-assets/pdf.worker.min.mjs",
  ),
);
const pdfjsVersion = (from: NodeRequire) =>
  JSON.parse(readFileSync(from.resolve("pdfjs-dist/package.json"), "utf8"))
    .version as string;
const assetsVersion = pdfjsVersion(
  createRequire(path.join(pdfAssetsRoot, "../../package.json")),
);
if (pdfjsVersion(libraryRequire) !== assetsVersion)
  throw new Error(
    `pdfjs-dist ${pdfjsVersion(libraryRequire)} differs from library-ui's ${assetsVersion}: pin the app's to it`,
  );

// library-ui's PdfReader fetches pdf.js's worker, image decoders, character
// maps and fonts at run time. This serves library-ui's pdf-assets set in dev and
// emits it in a build, under a path named for the pdfjs-dist version it was
// copied from. src/features/pdf-reader names the same prefix through
// __PDFJS_VERSION__.
function pdfjsAssets(): Plugin {
  const dir = `assets/pdfjs-${assetsVersion}`;
  const root = pdfAssetsRoot;
  const names = new Set(listFiles(root));
  return {
    name: "pdfjs-assets",
    configureServer(server) {
      server.middlewares.use(`/${dir}`, (req, res, next) => {
        let name: string;
        try {
          name = decodeURIComponent(req.url?.split("?")[0].slice(1) ?? "");
        } catch {
          return next();
        }
        if (!names.has(name)) return next();
        res.setHeader(
          "Content-Type",
          contentTypes[path.extname(name)] ?? "application/octet-stream",
        );
        res.end(readFileSync(path.join(root, name)));
      });
    },
    generateBundle() {
      for (const name of names)
        this.emitFile({
          type: "asset",
          fileName: `${dir}/${name}`,
          source: readFileSync(path.join(root, name)),
        });
    },
  };
}

// library-ui's display runtime, inline in the head: the stored theme and motion choices are on <html> before the
// first paint. The package holds the script, so the page never carries a copy.
function displayRuntime(): Plugin {
  return {
    name: "display-runtime",
    transformIndexHtml: () => [{ tag: "script", children: displayScript, injectTo: "head-prepend" }],
  };
}

export default defineConfig(({ mode }) => {
  // Dev-server-only vars (no VITE_ prefix → not exposed to the client bundle).
  // The dev server stands in for the consumer's reverse proxy, putting the API
  // on the SPA's origin so relative paths work in dev
  // exactly as they do behind a reverse proxy.
  const env = loadEnv(mode, process.cwd(), "");
  const apiProxyTarget = env.API_PROXY_TARGET || "http://localhost:3001";

  return {
    plugins: [react(), tailwindcss(), pdfjsAssets(), displayRuntime()],
    define: { __PDFJS_VERSION__: JSON.stringify(assetsVersion) },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
      dedupe: ["react", "react-dom"],
    },
    server: {
      proxy: {
        "/metacensus": {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
    // scripts/budget.mjs reads each chunk's imports from the manifest.
    build: { manifest: true },
    test: {
      pool: "threads",
    },
    optimizeDeps: {
      // Pre-bundle the lazy-loaded pdfjs-dist in the initial pass so opening a
      // paper's file doesn't trigger a mid-session re-optimization + reload.
      include: ["pdfjs-dist"],
    },
  };
});
