import { sql } from "drizzle-orm";
import { rawDb } from "./index";
import {
  getActiveRlsStore,
  rlsStorage,
  type RlsContext,
  type RlsMode,
  type RlsPortal,
} from "./rls-storage";

export type { RlsContext, RlsMode, RlsPortal };
export type RlsTx = Parameters<Parameters<typeof rawDb.transaction>[0]>[0];

async function applyRlsGucs(tx: RlsTx, ctx: RlsContext): Promise<void> {
  const mode = ctx.mode;
  const portal = ctx.portal ?? "";
  const userEmail = (ctx.userEmail ?? "").trim().toLowerCase();
  const userId =
    typeof ctx.userId === "number" && Number.isInteger(ctx.userId) && ctx.userId > 0
      ? String(ctx.userId)
      : "";
  const instituteId =
    typeof ctx.instituteId === "number" &&
    Number.isInteger(ctx.instituteId) &&
    ctx.instituteId > 0
      ? String(ctx.instituteId)
      : "";

  await tx.execute(
    sql`SELECT
      set_config('app.mode', ${mode}, true),
      set_config('app.portal', ${portal}, true),
      set_config('app.user_email', ${userEmail}, true),
      set_config('app.user_id', ${userId}, true),
      set_config('app.institute_id', ${instituteId}, true)`,
  );
}

/**
 * Executes a callback inside a transaction with transaction-local Postgres GUCs
 * consumed by the `rls.*` helpers and `gcec_app` RLS policies.
 *
 * When nested inside an existing `withRlsContext` call, it reuses the active
 * transaction (avoiding deadlocks under `pool.max = 1`), temporarily applies the
 * inner GUCs, and restores the outer GUCs in `finally`.
 */
export async function withRlsContext<T>(
  ctx: RlsContext,
  fn: (tx: RlsTx) => Promise<T>,
): Promise<T> {
  const active = getActiveRlsStore<RlsTx>();
  if (active) {
    await applyRlsGucs(active.tx, ctx);
    try {
      return await rlsStorage.run({ tx: active.tx, ctx }, () => fn(active.tx));
    } finally {
      await applyRlsGucs(active.tx, active.ctx);
    }
  }

  return rawDb.transaction(async (tx) => {
    await applyRlsGucs(tx, ctx);
    return rlsStorage.run({ tx, ctx }, () => fn(tx));
  });
}

function extractNumericUserId(sessionUserId: string): number | undefined {
  const match = /^user-(\d+)$/.exec(sessionUserId);
  if (!match) return undefined;
  const num = Number(match[1]);
  return Number.isInteger(num) && num > 0 ? num : undefined;
}

/**
 * Convenience wrapper that derives the `user` RLS context from a verified session.
 */
export async function withSessionRls<T>(
  session: {
    userId: string;
    email: string;
    portal: RlsPortal;
  },
  fn: (tx: RlsTx) => Promise<T>,
  opts?: { instituteId?: number },
): Promise<T> {
  return withRlsContext(
    {
      mode: "user",
      portal: session.portal,
      userEmail: session.email.trim().toLowerCase(),
      userId: extractNumericUserId(session.userId),
      instituteId: opts?.instituteId,
    },
    fn,
  );
}
