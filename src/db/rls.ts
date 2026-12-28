import { sql } from "drizzle-orm";
import { db } from "./index";

export type RlsMode = "auth_system" | "public_read" | "user";
export type RlsPortal = "STUDENT" | "INSTITUTE" | "A2A";

export interface RlsContext {
  mode: RlsMode;
  portal?: RlsPortal;
  userEmail?: string;
  userId?: number;
  instituteId?: number;
}

export type RlsTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Executes a callback inside a transaction with transaction-local Postgres GUCs
 * consumed by the `rls.*` SECURITY INVOKER helpers and `gcec_app` RLS policies.
 * Safe for Supabase Session/Transaction Poolers because `set_config(..., true)`
 * is automatically cleared on commit or rollback.
 */
export async function withRlsContext<T>(
  ctx: RlsContext,
  fn: (tx: RlsTx) => Promise<T>,
): Promise<T> {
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

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT
        set_config('app.mode', ${mode}, true),
        set_config('app.portal', ${portal}, true),
        set_config('app.user_email', ${userEmail}, true),
        set_config('app.user_id', ${userId}, true),
        set_config('app.institute_id', ${instituteId}, true)`,
    );
    return fn(tx);
  });
}
