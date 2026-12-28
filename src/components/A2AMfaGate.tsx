"use client";

import { useRouter } from "next/navigation";
import { AuthenticatorOnboardingModal } from "./AuthenticatorOnboardingModal";

export function A2AMfaGate() {
  const router = useRouter();

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <div className="w-full ui-section ui-section-warn p-8">
        <h1 className="font-display text-xl font-semibold text-brand dark:text-slate-100">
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
