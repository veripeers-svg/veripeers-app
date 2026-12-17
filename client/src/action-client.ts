// ============================================================================
// VeriPeers — STANDALONE ACTION CLIENT (deploy edition)
// ----------------------------------------------------------------------------
// Replaces `createActionClient` from "@hatch/space-sdk/client" (not public).
// Same contract the app was built against: calling api.someAction(args)
// POSTs { action: "someAction", args } to the /actions endpoint and resolves
// with the server's JSON result; a server error ({ error }) is thrown as an
// Error with that message, exactly like the hosted client behaved.
// ============================================================================

import type { z } from "zod";

type ActionShape = { request: z.ZodTypeAny; response: z.ZodTypeAny };

export type ActionClient<T> = {
  [K in keyof T]: T[K] extends ActionShape
    ? (args: z.input<T[K]["request"]>) => Promise<z.infer<T[K]["response"]>>
    : never;
};

export type ApiRequest<C, K extends keyof C> = C[K] extends (args: infer A) => unknown ? A : never;
export type ApiResponse<C, K extends keyof C> = C[K] extends (args: never) => Promise<infer R>
  ? R
  : never;

export function createActionClient<T>(options?: { endpoint?: string }): ActionClient<T> {
  const endpoint = options?.endpoint ?? "./actions";
  const handler: ProxyHandler<object> = {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      return async (args: unknown) => {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: prop, args: args ?? {} }),
        });
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          throw new Error(typeof data.error === "string" ? data.error : `Request failed (${res.status})`);
        }
        return data;
      };
    },
  };
  return new Proxy({}, handler) as ActionClient<T>;
}
