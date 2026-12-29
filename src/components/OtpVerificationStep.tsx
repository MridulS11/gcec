"use client";

import { useEffect, useState } from "react";
import { showSnackbar } from "@/lib/snackbar";
import { useDelayedFieldValidation } from "@/lib/use-delayed-field-validation";
import { RevealableInput } from "./RevealableInput";
import { TurnstileWidget } from "./TurnstileWidget";

interface OtpVerificationStepProps {
  email: string;
  purpose: "LOGIN" | "SIGNUP" | "RESET_PASSWORD";
  portal: "STUDENT" | "INSTITUTE" | "A2A";
  name?: string;
  department?: string;
  initialCooldownSec: number;
  initialTriesUsed: number;
  maxTries: number;
  turnstileSiteKey?: string;
  dark?: boolean;
  onBack: () => void;
  onVerified?: (result?: {
    redirectTo?: string;
    promptAuthenticator?: boolean;
    requiresAuthenticator?: boolean;
  }) => void;
}

export function OtpVerificationStep({
  email,
  purpose,
  portal,
  name,
  department,
  initialCooldownSec,
  initialTriesUsed,
  maxTries,
  turnstileSiteKey = "",
  dark = false,
  onBack,
  onVerified,
}: OtpVerificationStepProps) {
  const [otp, setOtp] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(initialCooldownSec);
  const [triesUsed, setTriesUsed] = useState(initialTriesUsed);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const requiresCaptcha =
    (purpose === "LOGIN" || purpose === "SIGNUP") && Boolean(turnstileSiteKey);

  const {
    fieldErrors,
    scheduleValidation,
    validateAll,
    setFieldError,
  } = useDelayedFieldValidation<"otp" | "captcha">({
    otp: () =>
      otp.length !== 6
        ? "Please enter the complete 6-digit OTP code."
        : undefined,
    captcha: () =>
      requiresCaptcha && !turnstileToken
        ? "Please complete the CAPTCHA verification to continue."
        : undefined,
  });

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    const result = validateAll(["otp", "captcha"]);
    if (!result.valid) {
      setError(result.firstError || "Please fix highlighted fields.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          purpose,
          portal,
          otp,
          turnstileToken: requiresCaptcha ? turnstileToken : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "That code is wrong or has expired. Check it, or request a new one.";
        setError(msg);
        showSnackbar(msg, "error");
        return;
      }
      setOtp("");
      if (data.resetVerified) {
        showSnackbar("OTP verified. Please set your new password.", "info");
        onVerified?.();
        return;
      }
      if (data.passwordReset) {
        showSnackbar(
          "Password updated successfully. Please log in with your new password.",
        );
        onVerified?.();
        return;
      }
      if (data.requiresAuthenticator) {
        showSnackbar(
          "Email OTP verified. Enter the 6-digit code from your authenticator app.",
          "info",
        );
        onVerified?.({ requiresAuthenticator: true });
        return;
      }
      if (data.promptAuthenticator) {
        showSnackbar(
          "Account verified! Set up your authenticator app or skip to continue.",
        );
        onVerified?.({
          redirectTo: data.redirectTo,
          promptAuthenticator: true,
        });
        return;
      }
      showSnackbar("Verification successful.");
      onVerified?.({ redirectTo: data.redirectTo });
      window.location.replace(data.redirectTo);
    } catch {
      const msg = "Network error while verifying OTP. Please try again.";
      setError(msg);
      showSnackbar(msg, "error");
    } finally {
      if (requiresCaptcha) {
        setTurnstileResetKey((k) => k + 1);
        setTurnstileToken("");
      }
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setError(null);
    setInfo(null);
    setResending(true);
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          purpose,
          portal,
          name,
          department,
          isResend: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (typeof data.retryAfterSec === "number" && data.retryAfterSec > 0) {
          setSecondsLeft(data.retryAfterSec);
        }
        if (data.locked) {
          setLocked(true);
          const msg = data.error || "Unable to resend OTP.";
          setError(msg);
          showSnackbar(msg, "error");
        } else if (res.status === 429 && typeof data.retryAfterSec === "number") {
          showSnackbar(
            `Please wait ${data.retryAfterSec}s before requesting another OTP.`,
            "error",
          );
        } else {
          const msg = data.error || "Unable to resend OTP.";
          setError(msg);
          showSnackbar(msg, "error");
        }
        return;
      }
      setSecondsLeft(data.cooldownSec);
      setTriesUsed(data.triesUsed);
      setInfo(`New OTP sent to ${email} (Attempt ${data.triesUsed}/${data.maxTries}).`);
      showSnackbar(`Verification code resent to ${email}.`, "info");
    } finally {
      setResending(false);
    }
  }

  function formatWait(sec: number): string {
    if (sec >= 60) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${m}m ${s}s`;
    }
    return `${sec}s`;
  }

  return (
    <form onSubmit={handleVerify} noValidate className="mt-6 space-y-4">
      <div
        className={`rounded-md border p-3 text-xs ${
          dark
            ? "border-slate-700 bg-slate-950 text-slate-300"
            : "border-blue-100 bg-blue-50 text-slate-700"
        }`}
      >
        We sent a 6-digit OTP to <strong>{email}</strong>. It expires in 5
        minutes. (OTP attempt {triesUsed} of {maxTries})
      </div>

      {info && (
        <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          {info}
        </p>
      )}

      <div>
        <label htmlFor="field-otpverificationstep-221"
          className={`block text-sm font-medium ${
            dark ? "text-slate-300" : "text-slate-700"
          }`}
        >
          6-Digit Email OTP
        </label>
        <div className="mt-1">
          <RevealableInput id="field-otpverificationstep-221"
            inputMode="numeric"
            autoComplete="off"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            centeredMono
            dark={dark}
            value={otp}
            onChange={(val) => {
              setOtp(val.replace(/\D/g, "").slice(0, 6));
              setError(null);
              scheduleValidation("otp");
            }}
            placeholder="000000"
            error={fieldErrors.otp}
          />
          <p className="mt-1 text-xs text-slate-600">Enter the 6-digit code.</p>
        </div>
      </div>

      {requiresCaptcha && turnstileSiteKey && (
        <TurnstileWidget
          siteKey={turnstileSiteKey}
          action={purpose === "SIGNUP" ? "signup_otp" : "login_otp"}
          dark={dark}
          resetKey={turnstileResetKey}
          error={fieldErrors.captcha}
          onTokenChange={(token) => {
            setTurnstileToken(token);
            if (token) {
              setFieldError("captcha", undefined);
            }
          }}
        />
      )}

      <button
        type="submit"
        disabled={
          submitting ||
          otp.length !== 6 ||
          (requiresCaptcha && !turnstileToken)
        }
        className="w-full rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors"
      >
        {submitting ? "Verifying OTP..." : "Verify OTP & Continue"}
      </button>

      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between pt-1 text-xs">
        <button
          type="button"
          onClick={onBack}
          className={
            dark
              ? "text-slate-400 hover:text-white"
              : "text-slate-600 hover:text-slate-900"
          }
        >
          ← Change details
        </button>

        <button
          type="button"
          disabled={secondsLeft > 0 || resending || locked}
          onClick={handleResend}
          className={`font-semibold disabled:opacity-50 ${
            dark
              ? "text-blue-400 hover:underline"
              : "text-blue-700 hover:underline"
          }`}
        >
          {locked
            ? `Locked (${formatWait(secondsLeft)})`
            : secondsLeft > 0
              ? `Resend OTP in ${formatWait(secondsLeft)}`
              : resending
                ? "Sending..."
                : "Resend OTP"}
        </button>
      </div>
    </form>
  );
}
