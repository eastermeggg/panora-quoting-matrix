import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error - plain ESM module, no type declarations
import { fetchMatrix } from "./notion/matrix.mjs";
// @ts-expect-error - plain ESM module, no type declarations
import { submitDemande } from "./notion/notify.mjs";

/**
 * Dev-server endpoint that serves the live Notion matrix at /api/matrix.
 * The integration token stays server-side. Responses are cached briefly so
 * rapid reloads don't hammer the Notion API. Requires NOTION_TOKEN in the env
 * (see .env.example); without it the endpoint returns 503 and the client falls
 * back to the bundled static dataset.
 */
function notionMatrixApi(token?: string): Plugin {
  let cache: unknown = null;
  let cachedAt = 0;
  const TTL_MS = 10_000;

  return {
    name: "notion-matrix-api",
    configureServer(server) {
      server.middlewares.use("/api/matrix", async (_req, res) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        if (!token) {
          res.statusCode = 503;
          res.end(JSON.stringify({ error: "NOTION_TOKEN not set — using bundled fallback data." }));
          return;
        }
        try {
          if (!cache || Date.now() - cachedAt > TTL_MS) {
            cache = await fetchMatrix(token);
            cachedAt = Date.now();
          }
          res.statusCode = 200;
          res.end(JSON.stringify(cache));
        } catch (e) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String((e as Error)?.message || e) }));
        }
      });

      // "Être prévenu" capture → one row per session in « Demandes de couverture »
      server.middlewares.use("/api/notify", async (req, res) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: "POST only" }));
          return;
        }
        if (!token) {
          res.statusCode = 503;
          res.end(JSON.stringify({ error: "NOTION_TOKEN not set — impossible d'enregistrer la demande." }));
          return;
        }
        try {
          let body = "";
          for await (const chunk of req) body += chunk;
          const payload = JSON.parse(body || "{}");
          const out = await submitDemande(token, payload);
          res.statusCode = 200;
          res.end(JSON.stringify(out));
        } catch (e) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String((e as Error)?.message || e) }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), notionMatrixApi(env.NOTION_TOKEN)],
  };
});
