"use client";

import { validatePasswordStrength } from "@/lib/password-policy";

interface PasswordStrengthChecklistProps {
  password: string;
  dark?: boolean;
}

export function PasswordStrengthChecklist({
  password,
  dark = false,
}: PasswordStrengthChecklistProps) {
  const { rules } = validatePasswordStrength(password);

  return (
    <ul
      className={`mt-2 space-y-1 rounded-md border px-3 py-2 text-xs ${
        dark
          ? "border-slate-800 bg-slate-950/70 text-slate-400"
          : "border-slate-200 bg-slate-50 text-slate-600"
      }`}
    >
      {rules.map((rule) => (
        <li
          key={rule.id}
          className={`flex items-center gap-2 ${
            rule.met
              ? dark
                ? "text-emerald-400"
                : "text-emerald-700"
              : ""
          }`}
        >
          <span aria-hidden="true" className="font-mono font-bold">
            {rule.met ? "✓" : "○"}
          </span>
          <span>{rule.label}</span>
        </li>
      ))}
    </ul>
  );
}
