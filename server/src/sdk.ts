// ============================================================================
// VeriPeers — STANDALONE SDK SHIM (VS Code / local edition)
// ----------------------------------------------------------------------------
// The hosted build imports `defineAction`, `z` and the `Ctx` type from
// "@hatch/space-sdk" (the Muse hosting runtime). That package is not public,
// so this local edition replaces it with this small file. It implements
// exactly the surface actions.ts uses:
//
//   defineAction({ description, request, response, handler })
//       -> a plain action descriptor. The local server (server/local-server.ts)
//          validates the request with the zod schema, calls handler(ctx, args)
//          and returns the handler's result as JSON.
//   ctx.db<typeof schema>()  -> the Drizzle database (bun:sqlite)
//   ctx.invalidateQueries()  -> no-op on the server (the client refetches)
//
// Nothing else in actions.ts needs the hosting runtime: there are no server
// session tokens in this MVP (see the note at the top of actions.ts), so the
// port is faithful — same validation, same handlers, same database schema.
// ============================================================================

import { z } from "zod";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";

export { z };

export type Ctx = {
  db: <S extends Record<string, unknown>>() => BunSQLiteDatabase<S>;
  invalidateQueries: () => void;
};

export type ActionDef<Req extends z.ZodTypeAny = z.ZodTypeAny, Res extends z.ZodTypeAny = z.ZodTypeAny> = {
  description?: string;
  request: Req;
  response: Res;
  handler: (ctx: Ctx, args: z.infer<Req>) => Promise<z.infer<Res>>;
};

export function defineAction<Req extends z.ZodTypeAny, Res extends z.ZodTypeAny>(
  def: ActionDef<Req, Res>,
): ActionDef<Req, Res> {
  return def;
}

export type ActionsModule = Record<string, ActionDef>;
