// ============================================================================
// VeriPeers — STANDALONE FIELDS STUB (VS Code / local edition)
// ----------------------------------------------------------------------------
// The hosted build used the `actionFields` build-time macro from
// "@hatch/space-sdk/fields" to spread zod-derived HTML attributes (name,
// maxLength, etc.) onto form inputs:  {...FIELDS.postProblem.title}
// Those attributes are a nicety, not behaviour — every input in the app is
// controlled and validated on the server. This stub returns an empty object
// for every action/field chain, so all spreads are harmless no-ops and the
// app behaves identically.
// ============================================================================

const empty: Record<string, never> = {};
const fieldsProxy: unknown = new Proxy(empty, {
  get: () => fieldsProxy,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function actionFields<T>(): any {
  return fieldsProxy;
}
