"use client";

import { useRouter } from "next/navigation";
import { AuthenticatorOnboardingModal } from "./AuthenticatorOnboardingModal";

export function A2AMfaGate() {
  const router = useRouter();

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <div className="w-full rounded-2xl border border-amber-200 bg-white p-8 shadow-sm dark:border-amber-800/60 dark:bg-slate-900">
        <h1 className="font-display text-xl font-semibold text-[#0B1F3A] dark:text-slate-100">
          Two-Factor Authentication Required
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Authenticator app verification (TOTP) is mandatory for all A2A Portal
          administrators. Complete setup to unlock your workspace.
        </p>
      </div>
      <AuthenticatorOnboardingModal
        open
        mandatory
        allowSkip={false}
        title="Mandatory A2A 2FA Setup"
        subtitle="Enroll an authenticator app before accessing A2A administrative tools."
        onSkipOrClose={() => {}}
        onConnected={() => {
          router.refresh();
        }}
      />
    </div>
  );
}
