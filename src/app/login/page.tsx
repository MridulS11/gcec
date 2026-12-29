"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { OtpVerificationStep } from "@/components/OtpVerificationStep";
import { AuthenticatorLoginStep } from "@/components/AuthenticatorLoginStep";
import { AuthenticatorOnboardingModal } from "@/components/AuthenticatorOnboardingModal";
import { PasswordStrengthChecklist } from "@/components/PasswordStrengthChecklist";
import { RevealableInput } from "@/components/RevealableInput";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { AuthBackground } from "@/components/AuthBackground";
import { GcecLogo } from "@/components/GcecLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { validatePasswordStrength } from "@/lib/password-policy";
import { showSnackbar } from "@/lib/snackbar";
import { useDelayedFieldValidation } from "@/lib/use-delayed-field-validation";

import { isValidEmail } from "@/lib/validation";

type PortalRole = "STUDENT" | "INSTITUTE";
type AuthMode = "LOGIN" | "SIGNUP" | "RESET_PASSWORD";
type ResetStep = "CAPTCHA" | "OTP" | "NEW_PASSWORD";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured: "Google login is not configured on the server.",
  google_access_denied: "Google sign-in was cancelled.",
  google_invalid_state: "Google sign-in session expired. Please try again.",
  google_token_exchange_failed: "Could not complete Google authentication.",
  google_userinfo_failed: "Unable to retrieve your Google profile details.",
  google_email_unverified: "Your Google account email must be verified.",
  account_deactivated: "This account is deactivated.",
  google_login_failed: "Unable to sign in with Google. Please try again.",
};

export default function LoginPage() {
  const router = useRouter();
  const [role, setRole] = useState<PortalRole>("STUDENT");
  const [mode, setMode] = useState<AuthMode>("LOGIN");
  const [resetStep, setResetStep] = useState<ResetStep>("CAPTCHA");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const {
    fieldErrors,
    scheduleValidation,
    validateAll,
    setFieldError,
    clearErrors,
  } = useDelayedFieldValidation<"fullName" | "email" | "password" | "confirmPassword" | "captcha">({
    fullName: () => {
      if (mode !== "SIGNUP") return undefined;
      if (fullName.trim().length < 2) {
        return "Please enter your full name (at least 2 characters).";
      }
      return undefined;
    },
    email: () => {
      if (!isValidEmail(email.trim())) {
        return "Please enter a valid email address.";
      }
      return undefined;
    },
    password: () => {
      if (!password) return "Please enter your password.";
      if (mode === "SIGNUP" || (mode === "RESET_PASSWORD" && resetStep === "NEW_PASSWORD")) {
        const strength = validatePasswordStrength(password);
        if (!strength.valid) {
          return strength.error || "Password does not meet complexity requirements.";
        }
      }
      return undefined;
    },
    confirmPassword: () => {
      if (mode !== "SIGNUP" && !(mode === "RESET_PASSWORD" && resetStep === "NEW_PASSWORD")) {
        return undefined;
      }
      if (!confirmPassword) {
        return mode === "RESET_PASSWORD"
          ? "Please confirm your new password."
          : "Please confirm your password.";
      }
      if (password !== confirmPassword) {
        return "Passwords do not match.";
      }
      return undefined;
    },
    captcha: () => {
      if (turnstileSiteKey && !turnstileToken) {
        return "Please complete the CAPTCHA verification to continue.";
      }
      return undefined;
    },
  });
  const [sendingOtp, setSendingOtp] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [quickLoading, setQuickLoading] = useState<string | null>(null);
  const sendingOtpRef = useRef(false);

  const [otpState, setOtpState] = useState<{
    cooldownSec: number;
    triesUsed: number;
    maxTries: number;
  } | null>(null);
  const [otpCooldownSec, setOtpCooldownSec] = useState(0);

  useEffect(() => {
    if (otpCooldownSec <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldownSec]);

  const [turnstileSiteKey, setTurnstileSiteKey] = useState<string>("");
  const [turnstileToken, setTurnstileToken] = useState<string>("");
  const [turnstileResetKey, setTurnstileResetKey] = useState<number>(0);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState<boolean>(false);
  const [quickLoginEnabled, setQuickLoginEnabled] = useState<boolean>(false);
  const [pendingPortalRedirect, setPendingPortalRedirect] = useState<string | null>(null);
  const [totpChallengeActive, setTotpChallengeActive] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/public-config", { cache: "no-store" })
      .then((r) => r.json())
      .then(
        (data: {
          turnstileSiteKey?: string | null;
          googleOAuthEnabled?: boolean;
          quickLoginEnabled?: boolean;
        }) => {
          if (!active) return;
          if (data.turnstileSiteKey) setTurnstileSiteKey(data.turnstileSiteKey);
          if (data.googleOAuthEnabled) setGoogleOAuthEnabled(true);
          setQuickLoginEnabled(Boolean(data.quickLoginEnabled));
        },
      )
      .catch(() => {});

    const url = new URL(window.location.href);
    const errCode = url.searchParams.get("error");
    const mfaMode = url.searchParams.get("mfa");
    const mfaEmail = url.searchParams.get("email");
    let errTimer: ReturnType<typeof setTimeout> | undefined;
    if (errCode || mfaMode === "totp") {
      if (mfaMode === "totp") {
        url.searchParams.delete("mfa");
        url.searchParams.delete("email");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
      errTimer = setTimeout(() => {
        if (!active) return;
        if (mfaMode === "totp") {
          if (mfaEmail) setEmail(mfaEmail);
          setTotpChallengeActive(true);
        }
        if (errCode) {
          const msg =
            OAUTH_ERROR_MESSAGES[errCode] || "Authentication failed. Please try again.";
          setFormError(msg);
          showSnackbar(msg, "error");
        }
      }, 0);
    }

    return () => {
      active = false;
      if (errTimer) clearTimeout(errTimer);
    };
  }, []);

  async function handleQuickLogin(
    preset: "STUDENT" | "APPROVED_STUDENT" | "VICE_CHANCELLOR",
  ) {
    if (!quickLoginEnabled) return;
    setQuickLoading(preset);
    try {
      const trimmedEmail = email.trim();
      const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
        ? trimmedEmail
        : undefined;
      const res = await fetch("/api/auth/quick-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset, email: validEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.redirectTo) {
        router.push(data.redirectTo);
        router.refresh();
      }
    } finally {
      setQuickLoading(null);
    }
  }

  async function triggerResetOtpSend(token: string) {
    const trimmedEmail = email.trim();
    if (!isValidEmail(trimmedEmail)) {
      const msg = "Please enter a valid email address first.";
      setFormError(msg);
      showSnackbar(msg, "error");
      return;
    }
    if (sendingOtpRef.current || otpCooldownSec > 0) return;
    sendingOtpRef.current = true;
    setFormError(null);
    setSendingOtp(true);
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail,
          purpose: "RESET_PASSWORD",
          portal: role,
          turnstileToken: token || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (
          res.status === 429 &&
          typeof data.retryAfterSec === "number" &&
          data.retryAfterSec > 0 &&
          !data.locked
        ) {
          setOtpCooldownSec(data.retryAfterSec);
        }
        const msg = data.error || "Failed to send OTP.";
        setFormError(msg);
        showSnackbar(msg, "error");
        setTurnstileResetKey((k) => k + 1);
        setTurnstileToken("");
        return;
      }
      showSnackbar(`Verification code sent to ${trimmedEmail}.`, "info");
      setOtpState({
        cooldownSec: data.cooldownSec,
        triesUsed: data.triesUsed,
        maxTries: data.maxTries,
      });
      setResetStep("OTP");
    } finally {
      sendingOtpRef.current = false;
      setSendingOtp(false);
    }
  }

  function handleStartForgotPassword() {
    const trimmedEmail = email.trim();
    if (!isValidEmail(trimmedEmail)) {
      const msg = "Please enter a valid email address first.";
      setFormError(msg);
      showSnackbar(msg, "error");
      return;
    }
    setFormError(null);
    setPassword("");
    setConfirmPassword("");
    setTurnstileToken("");
    setTurnstileResetKey((k) => k + 1);
    setMode("RESET_PASSWORD");
    setResetStep("CAPTCHA");
    if (!turnstileSiteKey) {
      void triggerResetOtpSend("");
    }
  }

  async function handleCompletePasswordReset(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const result = validateAll(["password", "confirmPassword"]);
    if (!result.valid) {
      setFormError(result.firstError || "Please fix highlighted fields.");
      return;
    }

    setResettingPassword(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Failed to update password.";
        setFormError(msg);
        showSnackbar(msg, "error");
        return;
      }
      showSnackbar(
        "Password updated successfully. Please log in with your new password.",
      );
      setMode("LOGIN");
      setResetStep("CAPTCHA");
      setPassword("");
      setConfirmPassword("");
      setFormError(null);
    } finally {
      setResettingPassword(false);
    }
  }

  async function handleSubmitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const fieldsToCheck: Array<"fullName" | "email" | "password" | "confirmPassword" | "captcha"> =
      mode === "SIGNUP"
        ? ["fullName", "email", "password", "confirmPassword", "captcha"]
        : ["email", "password", "captcha"];
    const result = validateAll(fieldsToCheck);
    if (!result.valid) {
      setFormError(result.firstError || "Please fix the highlighted fields.");
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          purpose: mode,
          portal: role,
          name: mode === "SIGNUP" ? fullName : undefined,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (
          res.status === 429 &&
          typeof data.retryAfterSec === "number" &&
          data.retryAfterSec > 0 &&
          !data.locked
        ) {
          setOtpCooldownSec(data.retryAfterSec);
        }
        const msg = data.error || "Failed to send OTP.";
        setFormError(msg);
        showSnackbar(msg, "error");
        return;
      }
      showSnackbar(`Verification code sent to ${email.trim()}.`, "info");
      setOtpState({
        cooldownSec: data.cooldownSec,
        triesUsed: data.triesUsed,
        maxTries: data.maxTries,
      });
    } catch {
      const msg = "Network error while sending OTP. Please try again.";
      setFormError(msg);
      showSnackbar(msg, "error");
    } finally {
      setTurnstileResetKey((k) => k + 1);
      setTurnstileToken("");
      setSendingOtp(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="focus:outline-none">
            <GcecLogo />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/"
              className="text-sm font-semibold text-slate-600 hover:text-brand"
            >
              ← Back to Home
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-12 lg:pl-[38%]">
        <AuthBackground />
        <div className="relative z-10 w-full max-w-md sm:px-4 lg:ml-8">
                    <h1 className="font-display text-3xl font-semibold text-brand">
            {mode === "LOGIN"
              ? "Login to A2A Portal"
              : mode === "SIGNUP"
                ? "Sign Up for A2A Portal"
                : "Reset Your Password"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {mode === "RESET_PASSWORD"
              ? resetStep === "CAPTCHA"
                ? "Complete security verification to receive your password reset OTP."
                : resetStep === "OTP"
                  ? "Verify the 6-digit OTP sent to your email."
                  : "Create a new password for your verified account."
              : "Select your portal type to continue."}
          </p>

          {/* Role Selector: Student vs Institute Management */}
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-md bg-slate-100 p-1">
            <button
              type="button"
              disabled={otpState !== null || totpChallengeActive || mode === "RESET_PASSWORD"}
              onClick={() => {
                setFormError(null);
                setPassword("");
                setConfirmPassword("");
                setRole("STUDENT");
              }}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                role === "STUDENT"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Student
            </button>
            <button
              type="button"
              disabled={otpState !== null || totpChallengeActive || mode === "RESET_PASSWORD"}
              onClick={() => {
                setFormError(null);
                setPassword("");
                setConfirmPassword("");
                setRole("INSTITUTE");
              }}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                role === "INSTITUTE"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Institute Management
            </button>
          </div>

          {totpChallengeActive ? (
            <AuthenticatorLoginStep
              email={email.trim() || undefined}
              onBack={() => {
                setTotpChallengeActive(false);
                setFormError(null);
              }}
            />
          ) : otpState ? (
            <OtpVerificationStep
              email={email.trim()}
              purpose={mode}
              portal={role}
              name={mode === "SIGNUP" ? fullName : undefined}
              initialCooldownSec={otpState.cooldownSec}
              initialTriesUsed={otpState.triesUsed}
              maxTries={otpState.maxTries}
              turnstileSiteKey={turnstileSiteKey}
              onBack={() => {
                setOtpState(null);
                if (mode === "RESET_PASSWORD") {
                  setResetStep("CAPTCHA");
                  setTurnstileToken("");
                  setTurnstileResetKey((k) => k + 1);
                }
              }}
              onVerified={(result) => {
                setOtpState(null);
                setPassword("");
                setConfirmPassword("");
                setFormError(null);
                if (mode === "RESET_PASSWORD") {
                  setResetStep("NEW_PASSWORD");
                  return;
                }
                if (result?.requiresAuthenticator) {
                  setTotpChallengeActive(true);
                  return;
                }
                if (result?.promptAuthenticator && result.redirectTo) {
                  setPendingPortalRedirect(result.redirectTo);
                }
              }}
            />
          ) : mode === "RESET_PASSWORD" && resetStep === "CAPTCHA" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void triggerResetOtpSend(turnstileToken);
              }}
              className="mt-6 space-y-4"
            >
              <div className="rounded-md border border-blue-100 bg-blue-50 px-3 py-2.5 text-xs text-slate-700">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    Resetting password for <strong>{email.trim()}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      clearErrors();
                      setTurnstileToken("");
                      setMode("LOGIN");
                      setResetStep("CAPTCHA");
                    }}
                    className="shrink-0 font-semibold text-blue-700 hover:underline"
                  >
                    Change
                  </button>
                </div>
              </div>

              {turnstileSiteKey && (
                <TurnstileWidget
                  siteKey={turnstileSiteKey}
                  action="reset_password"
                  resetKey={turnstileResetKey}
                  onTokenChange={(token) => {
                    setTurnstileToken(token);
                    if (token) {
                      void triggerResetOtpSend(token);
                    }
                  }}
                />
              )}

              {sendingOtp && (
                <p className="text-xs font-medium text-blue-700">
                  CAPTCHA verified. Sending password reset OTP...
                </p>
              )}

              <button
                type="submit"
                disabled={
                  sendingOtp ||
                  otpCooldownSec > 0 ||
                  (Boolean(turnstileSiteKey) && !turnstileToken)
                }
                className="w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors"
              >
                {sendingOtp
                  ? "Sending OTP..."
                  : otpCooldownSec > 0
                    ? `Wait ${otpCooldownSec}s`
                    : "Send Password Reset OTP"}
              </button>

              {(otpCooldownSec > 0 || formError) && (
                <p role="alert" className="ui-shake rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {otpCooldownSec > 0
                    ? `Please wait ${otpCooldownSec}s before requesting another OTP.`
                    : formError}
                </p>
              )}
            </form>
          ) : mode === "RESET_PASSWORD" && resetStep === "NEW_PASSWORD" ? (
            <form onSubmit={handleCompletePasswordReset} noValidate className="mt-6 space-y-4">
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
                OTP verified for <strong>{email.trim()}</strong>. Set your new password below.
              </div>

              <div>
                <label htmlFor="field-page-login-537" className="block text-sm font-medium text-slate-700">
                  New Password
                </label>
                <div className="mt-1">
                  <RevealableInput id="field-page-login-537"
                    required
                    value={password}
                    onChange={(val) => {
                      setPassword(val);
                      setFormError(null);
                      scheduleValidation("password");
                      if (confirmPassword) scheduleValidation("confirmPassword");
                    }}
                    placeholder="••••••••"
                    error={fieldErrors.password}
                  />
                </div>
                <PasswordStrengthChecklist password={password} />
              </div>

              <div>
                <label htmlFor="field-page-login-558" className="block text-sm font-medium text-slate-700">
                  Confirm New Password
                </label>
                <div className="mt-1">
                  <RevealableInput id="field-page-login-558"
                    required
                    value={confirmPassword}
                    onChange={(val) => {
                      setConfirmPassword(val);
                      setFormError(null);
                      scheduleValidation("confirmPassword");
                    }}
                    placeholder="••••••••"
                    error={fieldErrors.confirmPassword}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={resettingPassword}
                className="w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors"
              >
                {resettingPassword ? "Updating Password..." : "Update Password"}
              </button>

              {formError && (
                <p role="alert" className="ui-shake rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {formError}
                </p>
              )}
            </form>
          ) : (
            <form onSubmit={handleSubmitCredentials} noValidate className="mt-6 space-y-4">
              {mode === "SIGNUP" && (
                <div>
                  <label htmlFor="field-page-login-594" className="block text-sm font-medium text-slate-700">
                    {role === "STUDENT" ? "Full Name" : "Official Name"}
                  </label>
                  <input id="field-page-login-594"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      setFormError(null);
                      scheduleValidation("fullName");
                    }}
                    placeholder={
                      role === "STUDENT"
                        ? "Enter your full name"
                        : "e.g. Dr. Jane Doe"
                    }
                    aria-invalid={Boolean(fieldErrors.fullName)}
                    className={`mt-1 w-full rounded-md border px-3 py-2 text-sm focus:outline-none ${
                      fieldErrors.fullName
                        ? "border-red-500 ring-1 ring-red-500/30 focus:border-red-600"
                        : "border-slate-300 focus:border-blue-600"
                    }`}
                  />
                  {fieldErrors.fullName && (
                    <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.fullName}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="field-page-login-627" className="block text-sm font-medium text-slate-700">
                  {role === "STUDENT" ? "Email Address" : "Institutional Email"}
                </label>
                <input id="field-page-login-627"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setFormError(null);
                    scheduleValidation("email");
                  }}
                  placeholder={
                    role === "STUDENT"
                      ? "student@example.com"
                      : "registrar@institute.edu"
                  }
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={`mt-1 w-full rounded-md border px-3 py-2 text-sm focus:outline-none ${
                    fieldErrors.email
                      ? "border-red-500 ring-1 ring-red-500/30 focus:border-red-600"
                      : "border-slate-300 focus:border-blue-600"
                  }`}
                />
                {fieldErrors.email && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                    Password
                  </label>
                  {mode === "LOGIN" && (
                    <button
                      type="button"
                      onClick={handleStartForgotPassword}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="mt-1">
                  <RevealableInput
                    id="login-password" aria-label="••••••••"
                    required
                    value={password}
                    onChange={(val) => {
                      setPassword(val);
                      setFormError(null);
                      scheduleValidation("password");
                      if (mode === "SIGNUP" && confirmPassword) {
                        scheduleValidation("confirmPassword");
                      }
                    }}
                    placeholder="••••••••"
                    error={fieldErrors.password}
                  />
                </div>
                {mode === "SIGNUP" && (
                  <PasswordStrengthChecklist password={password} />
                )}
              </div>

              {mode === "SIGNUP" && (
                <div>
                  <label htmlFor="field-page-login-696" className="block text-sm font-medium text-slate-700">
                    Confirm Password
                  </label>
                  <div className="mt-1">
                    <RevealableInput id="field-page-login-696"
                      required
                      value={confirmPassword}
                      onChange={(val) => {
                        setConfirmPassword(val);
                        setFormError(null);
                        scheduleValidation("confirmPassword");
                      }}
                      placeholder="••••••••"
                      error={fieldErrors.confirmPassword}
                    />
                  </div>
                </div>
              )}

              {turnstileSiteKey && (
                <TurnstileWidget
                  key={`auth-turnstile-${mode}-${role}`}
                  siteKey={turnstileSiteKey}
                  action={mode === "SIGNUP" ? "signup" : "login"}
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
                  sendingOtp ||
                  otpCooldownSec > 0 ||
                  (Boolean(turnstileSiteKey) && !turnstileToken)
                }
                className="w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50 transition-colors"
              >
                {sendingOtp
                  ? "Sending OTP..."
                  : otpCooldownSec > 0
                    ? `Wait ${otpCooldownSec}s`
                    : mode === "LOGIN"
                      ? `Login as ${role === "STUDENT" ? "Student" : "Institute"}`
                      : `Sign Up as ${role === "STUDENT" ? "Student" : "Institute"}`}
              </button>

              {formError && (
                <p role="alert" className="ui-shake rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {formError}
                </p>
              )}
            </form>
          )}

          {!otpState && !totpChallengeActive && role === "STUDENT" && mode !== "RESET_PASSWORD" && googleOAuthEnabled && (
            <div className="mt-4">
              <div className="relative flex items-center py-2">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 shrink text-xs font-semibold text-slate-400">
                  Or
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>
              <a
                href="/api/auth/google/start"
                className="mt-1 flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition-colors"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Continue with Google
              </a>
            </div>
          )}

          {!otpState && !totpChallengeActive && (
            <div className="mt-5 border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
              {mode === "LOGIN" ? (
                <>
                  Don&apos;t have an account?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      clearErrors();
                      setPassword("");
                      setConfirmPassword("");
                      setTurnstileToken("");
                      setMode("SIGNUP");
                    }}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    Sign Up
                  </button>
                </>
              ) : (
                <>
                  {mode === "RESET_PASSWORD" ? "Remembered your password? " : "Already registered? "}
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setPassword("");
                      setConfirmPassword("");
                      setTurnstileToken("");
                      setResetStep("CAPTCHA");
                      setMode("LOGIN");
                    }}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    Login
                  </button>
                </>
              )}
            </div>
          )}

          {quickLoginEnabled && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <p className="text-center text-xs font-semibold text-slate-400">
                Quick Demo Login
              </p>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={quickLoading !== null}
                  onClick={() => handleQuickLogin("STUDENT")}
                  className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {quickLoading === "STUDENT" ? "Signing in..." : "Student"}
                </button>
                <button
                  type="button"
                  disabled={quickLoading !== null}
                  onClick={() => handleQuickLogin("APPROVED_STUDENT")}
                  className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                >
                  {quickLoading === "APPROVED_STUDENT"
                    ? "Signing in..."
                    : "Approved Student"}
                </button>
                <button
                  type="button"
                  disabled={quickLoading !== null}
                  onClick={() => handleQuickLogin("VICE_CHANCELLOR")}
                  className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {quickLoading === "VICE_CHANCELLOR"
                    ? "Signing in..."
                    : "Vice-Chancellor"}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
      <AuthenticatorOnboardingModal
        open={pendingPortalRedirect !== null}
        allowSkip
        onSkipOrClose={() => {
          const dest = pendingPortalRedirect;
          setPendingPortalRedirect(null);
          if (dest) window.location.replace(dest);
        }}
        onConnected={() => {
          const dest = pendingPortalRedirect;
          setPendingPortalRedirect(null);
          if (dest) window.location.replace(dest);
        }}
      />
    </div>
  );
}
