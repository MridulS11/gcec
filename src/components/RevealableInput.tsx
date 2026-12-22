"use client";

import { useEffect, useRef, useState } from "react";

interface RevealableInputProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  maxLength?: number;
  minLength?: number;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  autoComplete?: string;
  pattern?: string;
  dark?: boolean;
  centeredMono?: boolean;
  error?: string | null;
  className?: string;
  "aria-label"?: string;
}

export function RevealableInput({
  id,
  name,
  value,
  onChange,
  placeholder,
  disabled = false,
  required = false,
  maxLength,
  minLength,
  inputMode,
  autoComplete,
  pattern,
  dark = false,
  centeredMono = false,
  error,
  className = "",
  "aria-label": ariaLabel,
}: RevealableInputProps) {
  const [revealed, setRevealed] = useState(false);
  const [pupil, setPupil] = useState({ x: 0, y: 0 });
  const eyeSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!revealed) return;

    const handleMouseMove = (e: MouseEvent) => {
      const svg = eyeSvgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const angle = Math.atan2(dy, dx);
      const dist = Math.min(2.2, Math.hypot(dx, dy) / 45);
      setPupil({
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
      });
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }, [revealed]);

  const baseBorder = error
    ? "border-red-500 ring-1 ring-red-500/30 focus:border-red-600"
    : dark
      ? "border-slate-700 focus:border-blue-500"
      : "border-slate-300 focus:border-blue-600";

  const colorClasses = dark
    ? "bg-slate-950 text-white placeholder:text-slate-500"
    : "bg-white text-slate-900 placeholder:text-slate-400";

  const typographyClasses = centeredMono
    ? "pl-10 pr-10 text-center font-mono text-base tracking-[0.28em]"
    : "px-3 pr-10 text-sm";

  return (
    <div className="w-full">
      <div className="relative">
        <input
          id={id}
          name={name}
          type={revealed ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          maxLength={maxLength}
          minLength={minLength}
          inputMode={inputMode}
          autoComplete={autoComplete}
          pattern={pattern}
          aria-invalid={Boolean(error)}
          aria-label={ariaLabel}
          className={`w-full rounded-md border py-2 focus:outline-none disabled:opacity-50 transition-colors ${baseBorder} ${colorClasses} ${typographyClasses} ${className}`}
        />
        <button
          type="button"
          onClick={() => {
            setRevealed((prev) => {
              if (prev) setPupil({ x: 0, y: 0 });
              return !prev;
            });
          }}
          aria-label={revealed ? "Hide value" : "Show value"}
          title={revealed ? "Hide" : "Reveal"}
          tabIndex={-1}
          className={`absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 transition-colors ${
            dark
              ? "text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          }`}
        >
          {revealed ? (
            <svg
              ref={eyeSvgRef}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              className="h-5 w-5"
            >
              {/* Raised eyebrow */}
              <path
                strokeLinecap="round"
                strokeWidth="1.9"
                d="M4.2 6.6Q12 3.2 19.8 6.6"
              />
              {/* Open eye contour */}
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.75"
                d="M2.5 14Q12 7.8 21.5 14Q12 20.2 2.5 14Z"
              />
              {/* Cursor-tracking iris */}
              <circle
                cx={12 + pupil.x * 0.45}
                cy={14 + pupil.y * 0.45}
                r="3.1"
                stroke="currentColor"
                strokeWidth="1.4"
                fill="none"
              />
              {/* Cursor-tracking pupil */}
              <circle
                cx={12 + pupil.x}
                cy={14 + pupil.y}
                r="1.5"
                fill="currentColor"
                stroke="none"
              />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              className="h-5 w-5"
            >
              {/* Relaxed eyebrow */}
              <path
                strokeLinecap="round"
                strokeWidth="1.9"
                d="M4.2 8.2Q12 5.2 19.8 8.2"
              />
              {/* Closed eyelid */}
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.85"
                d="M2.8 13.4Q12 19 21.2 13.4"
              />
              {/* Downward eyelashes */}
              <path
                strokeLinecap="round"
                strokeWidth="1.55"
                d="M6.4 15.6L5.1 17.9M10 16.9L9.4 19.5M14 16.9L14.6 19.5M17.6 15.6L18.9 17.9"
              />
            </svg>
          )}
        </button>
      </div>
      {error && (
        <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
