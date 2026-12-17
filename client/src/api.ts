// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to `./actions` and returns the typed response.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (bun:sqlite, file APIs, etc.). With
// `verbatimModuleSyntax: true`, dropping `type` is a compile error.

import type { Actions } from "../../server/src/actions";
import { createActionClient } from "./action-client";

// ---------------------------------------------------------------------------
// API BASE URL (Netlify deployment — see netlify.toml at the project root
// and the "Deploy on Netlify" section of the For Developers page).
//
// Hosted build (default): the client and the server actions are served by
// the same runtime, so actions are called at the relative `./actions`
// endpoint — exactly what createActionClient does when given no options.
//
// Split deployment (e.g. the static frontend on Netlify + the actions on
// the company's own Node/Express server): set the environment variable
// VITE_API_BASE_URL at build time to that server's base URL, e.g.
//   VITE_API_BASE_URL=https://api.veripeers.com
// and every action call goes to `${VITE_API_BASE_URL}/actions` instead.
// When the variable is unset or empty, behaviour is EXACTLY the default
// above — nothing changes for the hosted build.
// ---------------------------------------------------------------------------
const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
const apiBaseUrl = (viteEnv?.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");

export const api = createActionClient<typeof Actions>(
  apiBaseUrl ? { endpoint: `${apiBaseUrl}/actions` } : undefined,
);

// Re-exported for convenience so client code can do
//
//     import { api, type ApiResponse } from "./api";
//     type Article = ApiResponse<typeof api, "listArticles">["articles"][number];
//
// They are also available directly from "./action-client".
export type { ApiRequest, ApiResponse } from "./action-client";
