import { AsyncLocalStorage } from "node:async_hooks";

export type RlsMode = "auth_system" | "public_read" | "user";
export type RlsPortal = "STUDENT" | "INSTITUTE" | "A2A";

export interface RlsContext {
  mode: RlsMode;
  portal?: RlsPortal;
  userEmail?: string;
  userId?: number;
  instituteId?: number;
}

export interface TxMutex {
  tail: Promise<void>;
}

export function createTxMutex(): TxMutex {
  return { tail: Promise.resolve() };
}

export interface RlsStore<TTx = unknown> {
  tx: TTx;
  ctx: RlsContext;
  childMutex: TxMutex;
}

// Shared AsyncLocalStorage keyed on globalThis so Next.js/Turbopack module
// boundaries always reference the exact same RLS transaction context store.
const globalForRls = globalThis as unknown as {
  gcecRlsStorage?: AsyncLocalStorage<RlsStore>;
};

export const rlsStorage: AsyncLocalStorage<RlsStore> =
  globalForRls.gcecRlsStorage ?? new AsyncLocalStorage<RlsStore>();

if (!globalForRls.gcecRlsStorage) {
  globalForRls.gcecRlsStorage = rlsStorage;
}

export function getActiveRlsStore<TTx = unknown>(): RlsStore<TTx> | undefined {
  return rlsStorage.getStore() as RlsStore<TTx> | undefined;
}
