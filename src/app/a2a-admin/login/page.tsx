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
import { ThemeToggle, useIsDark } from "@/components/ThemeToggle";
import { validatePasswordStrength } from "@/lib/password-policy";
import { showSnackbar } from "@/lib/snackbar";
import { useDelayedFieldValidation } from "@/lib/use-delayed-field-validation";

import { isValidEmail } from "@/lib/validation";

type AuthMode = "LOGIN" | "SIGNUP" | "RESET_PASSWORD";
type ResetStep = "CAPTCHA" | "OTP" | "NEW_PASSWORD";

export default function A2AAdminLoginPage() {
  const router = useRouter();
  const isDark = useIsDark();
  const [mode, setMode] = useState<AuthMode>("LOGIN");
  const [resetStep, setResetStep] = useState<ResetStep>("CAPTCHA");
  const [fullName, setFullName] = useState("");
  const [department, setDepartment] = useState("HQ_SCRUTINY");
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
        return "Please enter a valid official email address.";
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
  const [quickLoading, setQuickLoading] = useState(false);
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
          quickLoginEnabled?: boolean;
        }) => {
          if (!active) return;
          if (data.turnstileSiteKey) setTurnstileSiteKey(data.turnstileSiteKey);
          setQuickLoginEnabled(Boolean(data.quickLoginEnabled));
        },
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleQuickLogin() {
    if (!quickLoginEnabled) return;
    setQuickLoading(true);
    try {
      const res = await fetch("/api/auth/quick-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset: "SUPER_ADMIN" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.redirectTo) {
        router.push(data.redirectTo);
        router.refresh();
      }
    } finally {
      setQuickLoading(false);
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
          portal: "A2A",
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
          portal: "A2A",
          name: mode === "SIGNUP" ? fullName : undefined,
          department: mode === "SIGNUP" ? department : undefined,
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
            <GcecLogo portalEnd="Admin End" />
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
        <AuthBackground dark={isDark} />
        <div className="relative z-10 w-full max-w-md sm:px-4 lg:ml-8">
                    <h1 className="font-display text-3xl font-semibold text-brand">
            {mode === "LOGIN"
              ? "A2A Admin Login"
              : mode === "SIGNUP"
                ? "A2A Admin Sign Up"
                : "Reset Admin Password"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {mode === "RESET_PASSWORD"
              ? resetStep === "CAPTCHA"
                ? "Complete security verification to receive your password reset OTP."
                : resetStep === "OTP"
                  ? "Verify the 6-digit OTP sent to your official email."
                  : "Create a new password for your verified official account."
              : "For authorized GCEC HQ, Mission, Zonal, and Department officials."}
          </p>

          {/* Login / Sign Up Switcher */}
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-md bg-slate-100 p-1">
            <button
              type="button"
              disabled={otpState !== null || totpChallengeActive || (mode === "RESET_PASSWORD" && resetStep === "NEW_PASSWORD")}
              onClick={() => {
                setFormError(null);
                setPassword("");
                setConfirmPassword("");
                setTurnstileToken("");
                setResetStep("CAPTCHA");
                setMode("LOGIN");
              }}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                mode === "LOGIN"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Login
            </button>
            <button
              type="button"
              disabled={otpState !== null || totpChallengeActive || mode === "RESET_PASSWORD"}
              onClick={() => {
                setFormError(null);
                setPassword("");
                setConfirmPassword("");
                setTurnstileToken("");
                setResetStep("CAPTCHA");
                setMode("SIGNUP");
              }}
              className={`rounded-sm px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                mode === "SIGNUP"
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Sign Up
            </button>
          </div>

          {totpChallengeActive ? (
            <AuthenticatorLoginStep
              email={email.trim() || undefined}
              dark={isDark}
              onBack={() => {
                setTotpChallengeActive(false);
                setFormError(null);
              }}
            />
          ) : otpState ? (
            <OtpVerificationStep
              email={email.trim()}
              purpose={mode}
              portal="A2A"
              name={mode === "SIGNUP" ? fullName : undefined}
              department={mode === "SIGNUP" ? department : undefined}
              initialCooldownSec={otpState.cooldownSec}
              initialTriesUsed={otpState.triesUsed}
              maxTries={otpState.maxTries}
              turnstileSiteKey={turnstileSiteKey}
              dark={isDark}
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
              <div className="rounded-md border border-blue-100 bg-blue-50 px-3 py-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    Resetting password for <strong className="text-slate-900">{email.trim()}</strong>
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
                  dark={isDark}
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
                <p role="alert" className="ui-shake rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300">
                  {otpCooldownSec > 0
                    ? `Please wait ${otpCooldownSec}s before requesting another OTP.`
                    : formError}
                </p>
              )}
            </form>
          ) : mode === "RESET_PASSWORD" && resetStep === "NEW_PASSWORD" ? (
            <form onSubmit={handleCompletePasswordReset} noValidate className="mt-6 space-y-4">
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-700/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                OTP verified for <strong>{email.trim()}</strong>. Set your new password below.
              </div>

              <div>
                <label htmlFor="field-page-admin-497" className="block text-sm font-medium text-slate-700">
                  New Password
                </label>
                <div className="mt-1">
                  <RevealableInput id="field-page-admin-497"
                    required
                    dark={isDark}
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
                <PasswordStrengthChecklist password={password} dark={isDark} />
              </div>

              <div>
                <label htmlFor="field-page-admin-519" className="block text-sm font-medium text-slate-700">
                  Confirm New Password
                </label>
                <div className="mt-1">
                  <RevealableInput id="field-page-admin-519"
                    required
                    dark={isDark}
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
                <p role="alert" className="ui-shake rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300">
                  {formError}
                </p>
              )}
            </form>
          ) : (
            <form onSubmit={handleSubmitCredentials} noValidate className="mt-6 space-y-4">
              {mode === "SIGNUP" && (
                <>
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                    Invite-only: Your official email must already have an A2A
                    staff invitation before you can sign up.
                  </p>
                  <div>
                    <label htmlFor="field-page-admin-561" className="block text-sm font-medium text-slate-700">
                      Full Name
                    </label>
                    <input id="field-page-admin-561"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        setFormError(null);
                        scheduleValidation("fullName");
                      }}
                      placeholder="Enter your full name"
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      className={`mt-1 w-full rounded-md border bg-white px-3 py-2 text-sm focus:outline-none ${
                        fieldErrors.fullName
                          ? "border-red-500 ring-1 ring-red-500/30 focus:border-red-600"
                          : "border-slate-300 focus:border-blue-600"
                      }`}
                    />
                    {fieldErrors.fullName && (
                      <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="field-page-admin-588" className="block text-sm font-medium text-slate-700">
                      Department / Office
                    </label>
                    <select id="field-page-admin-588"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    >
                      <option value="HQ_SCRUTINY">
                        HQ Admissions &amp; Scrutiny
                      </option>
                      <option value="SCHEME">
                        Scholarship &amp; Scheme Division
                      </option>
                      <option value="MISSION">Overseas Mission</option>
                      <option value="ZONAL">Zonal / Sub-Zonal Office</option>
                      <option value="GRIEVANCE">
                        Grievance Redressal Cell
                      </option>
                      <option value="ALUMNI">Alumni Relations</option>
                      <option value="CMS">CMS &amp; Editorial</option>
                      <option value="FINANCE">
                        Finance &amp; Disbursement
                      </option>
                    </select>
                  </div>
                </>
              )}

              <div>
                <label htmlFor="field-page-admin-618" className="block text-sm font-medium text-slate-700">
                  Official Email
                </label>
                <input id="field-page-admin-618"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setFormError(null);
                    scheduleValidation("email");
                  }}
                  placeholder="officer@gcec.gov.in"
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={`mt-1 w-full rounded-md border bg-white px-3 py-2 text-sm focus:outline-none ${
                    fieldErrors.email
                      ? "border-red-500 ring-1 ring-red-500/30 focus:border-red-600"
                      : "border-slate-300 focus:border-blue-600"
                  }`}
                />
                {fieldErrors.email && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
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
                    dark={isDark}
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
                  <PasswordStrengthChecklist password={password} dark={isDark} />
                )}
              </div>

              {mode === "SIGNUP" && (
                <div>
                  <label htmlFor="field-page-admin-684" className="block text-sm font-medium text-slate-700">
                    Confirm Password
                  </label>
                  <div className="mt-1">
                    <RevealableInput id="field-page-admin-684"
                      required
                      dark={isDark}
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
                  key={`a2a-turnstile-${mode}`}
                  siteKey={turnstileSiteKey}
                  action={mode === "SIGNUP" ? "signup" : "login"}
                  dark={isDark}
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
                      ? "Login to A2A Admin"
                      : "Sign Up for A2A Admin"}
              </button>

              {formError && (
                <p role="alert" className="ui-shake rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300">
                  {formError}
                </p>
              )}
            </form>
          )}

          {!otpState && !totpChallengeActive && (
            <div className="mt-5 border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
              {mode === "LOGIN" ? (
                <>
                  Need an A2A admin account?{" "}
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
              <p className="text-center text-xs font-semibold text-slate-500">
                Quick Demo Login
              </p>
              <button
                type="button"
                disabled={quickLoading}
                onClick={handleQuickLogin}
                className="mt-2.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {quickLoading ? "Signing in..." : "Super-Admin (A2A Portal)"}
              </button>
            </div>
          )}
        </div>
      </main>
      <AuthenticatorOnboardingModal
        open={pendingPortalRedirect !== null}
        allowSkip
        dark={isDark}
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
