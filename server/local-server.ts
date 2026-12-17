// ============================================================================
// VeriPeers — STANDALONE SERVER (deploy edition)
// ----------------------------------------------------------------------------
// Run with:  bun run server/local-server.ts        (or the "start" script)
//
// What it does:
//   1. Opens a local SQLite database file (./veripeers.db) and applies every
//      migration in ./drizzle in order, exactly once (tracked in a
//      __local_migrations table). On a free host with an ephemeral disk the file resets
//      on restart/redeploy and the app re-seeds its labelled demo data.
//   2. Serves POST /actions  { action: "signIn", args: { ... } }
//      by dispatching to the matching handler in server/src/actions.ts,
//      validating args with that action's zod request schema first.
//      Errors come back as { error: "plain message" } with HTTP 400 — the
//      client turns that into the same Error the hosted build shows.
//   3. Serves the built client from ./client/dist (run `bun run build`
//      first, or just use `bun run start`, which builds and then serves).
//      For day-to-day development use `bun run dev` instead: Vite serves
//      the client with hot reload and proxies /actions to this server.
//
// Port: PORT env var, default 8787. Open http://localhost:8787
// ============================================================================

import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./src/schema";
import type { Ctx } from "./src/sdk";

// The Actions object is exported from actions.ts — find it without assuming
// a name beyond the module's own exports (it exports `Actions`).
import * as ActionsModule from "./src/actions";

const root = join(import.meta.dir, "..");
const dbPath = join(root, "veripeers.db");
const sqlite = new Database(dbPath, { create: true });

// --- Apply migrations once, in filename order -------------------------------
sqlite.exec(
  "CREATE TABLE IF NOT EXISTS __local_migrations (name TEXT PRIMARY KEY, applied_at TEXT)",
);
const applied = new Set(
  sqlite.query("SELECT name FROM __local_migrations").values().map((r) => String(r[0])),
);
const migrationDir = join(root, "drizzle");
for (const file of readdirSync(migrationDir).filter((f) => f.endsWith(".sql")).sort()) {
  if (applied.has(file)) continue;
  const sql = readFileSync(join(migrationDir, file), "utf8");
  // Drizzle migrations separate statements with a marker comment.
  for (const stmt of sql.split("--> statement-breakpoint")) {
    const s = stmt.trim();
    if (s) sqlite.exec(s);
  }
  sqlite.query("INSERT INTO __local_migrations (name, applied_at) VALUES (?, ?)").run(
    file,
    new Date().toISOString(),
  );
  console.log(`[veripeers] applied migration ${file}`);
}

const db = drizzle(sqlite, { schema });

const ctx: Ctx = {
  // actions.ts calls ctx.db<typeof schema>() — return the one database.
  db: () => db as never,
  invalidateQueries: () => {},
};

type AnyAction = {
  request: { parse: (v: unknown) => unknown };
  handler: (ctx: Ctx, args: never) => Promise<unknown>;
};
const actions = ((ActionsModule as unknown as { Actions?: Record<string, AnyAction> }).Actions ??
  {}) as Record<string, AnyAction>;

const distDir = join(root, "client", "dist");
const port = Number(process.env.PORT ?? 8787);

Bun.serve({
  port,
  async fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === "/actions" && req.method === "POST") {
      try {
        const body = (await req.json()) as { action?: string; args?: unknown };
        const action = body.action ? actions[body.action] : undefined;
        if (!action) {
          return Response.json({ error: `Unknown action: ${body.action}` }, { status: 404 });
        }
        const args = action.request.parse(body.args ?? {});
        const result = await action.handler(ctx, args as never);
        return Response.json(result ?? {});
      } catch (err) {
        const message = err instanceof Error ? err.message : "Something went wrong.";
        return Response.json({ error: message }, { status: 400 });
      }
    }

    // Static client (production build). SPA fallback to index.html.
    if (existsSync(distDir)) {
      const filePath = join(distDir, url.pathname === "/" ? "index.html" : url.pathname);
      const file = Bun.file(filePath);
      if (await file.exists()) return new Response(file);
      return new Response(Bun.file(join(distDir, "index.html")), {
        headers: { "Content-Type": "text/html" },
      });
    }
    return new Response(
      "VeriPeers API is running. Build the client first:  bun run build  (or use bun run dev for development).",
      { status: 200 },
    );
  },
});

console.log(`[veripeers] local server on http://localhost:${port}  (db: ${dbPath})`);
