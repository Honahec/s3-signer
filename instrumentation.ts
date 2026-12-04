export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build" &&
    process.env.POCKET_ID_API_KEY?.trim()) {
    const { startOidcAccessReconciliation } = await import("@/lib/oidc-user-access");
    startOidcAccessReconciliation();
  }
}
