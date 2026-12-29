"use client";

import { useState } from "react";
import { RevealableInput } from "./RevealableInput";

export interface StepUpAuthValues {
  password: string;
  totpCode: string;
}

/**
 * Modal prompting the signed-in user to reauthenticate with their current
 * password (or 6-digit authenticator code if enrolled) before executing a
 * high-risk action (#35, #109).
 */
export function StepUpAuthModal({
  open,
  title = "Confirm Your Identity",
  description = "This sensitive action requires reauthentication. Enter your current password or 6-digit authenticator code.",
  confirmLabel = "Verify & Continue",
  busy = false,
  error = null,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title?: string;
  description?: string;
  confirmLabel?: string;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (values: StepUpAuthValues) => void | Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");

  if (!open) return null;

  function handleClose() {
    setPassword("");
    setTotpCode("");
    onCancel();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await onConfirm({
      password: password.trim(),
      totpCode: totpCode.replace(/\D/g, ""),
    });
  }

  const canSubmit = password.trim().length > 0 || totpCode.replace(/\D/g, "").length === 6;

  return (
    <div className="ui-overlay fixed inset-0 z-60 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md space-y-4 border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {description}
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label htmlFor="field-stepupauthmodal-73" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Current Password
            </label>
            <RevealableInput id="field-stepupauthmodal-73"
              value={password}
              onChange={(val) => setPassword(val)}
              placeholder="Enter current password"
              autoComplete="current-password"
            />
          </div>
          <div>
            <label htmlFor="field-stepupauthmodal-84" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Or 6-Digit Authenticator Code (if enabled)
            </label>
            <RevealableInput id="field-stepupauthmodal-84"
              inputMode="numeric"
              maxLength={6}
              value={totpCode}
              onChange={(val) =>
                setTotpCode(val.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="000000"
            />
            <p className="mt-1 text-xs text-slate-600">Enter the 6-digit code.</p>
          </div>
        </div>

        {error && (
          <p role="alert" className="bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            className="border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !canSubmit}
            className="bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {busy ? "Verifying..." : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
