export type SnackbarVariant = "success" | "error" | "info";

export const SNACKBAR_EVENT = "gcec-snackbar";

export interface SnackbarDetail {
  message: string;
  variant: SnackbarVariant;
  durationMs: number;
}

/**
 * Dispatches a global top-right snackbar notification from any client component.
 */
export function showSnackbar(
  message: string,
  variant: SnackbarVariant = "success",
  durationMs = 5000,
): void {
  if (typeof window === "undefined") return;
  const trimmed = message.trim();
  if (!trimmed) return;

  window.dispatchEvent(
    new CustomEvent<SnackbarDetail>(SNACKBAR_EVENT, {
      detail: {
        message: trimmed,
        variant,
        durationMs,
      },
    }),
  );
}
