/**
 * Runs once when the server starts, before it handles any request (Project Plan 0.11, SEC-051).
 * Node-only work lives in server/startup.ts so this file stays valid for every runtime.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Settings are checked when the server starts, not while `next build` compiles the app.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { checkStartup } = await import("./server/startup");
  checkStartup();
}
