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
      const dist = Math.min(2.5, Math.hypot(dx, dy) / 45);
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
          className={`absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 transition-colors ${
            dark
              ? "text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          }`}
        >
          {revealed ? (
            <svg aria-hidden="true"
              ref={eyeSvgRef}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              className="h-6 w-6"
            >
              {/* Raised eyebrow */}
              <path
                strokeLinecap="round"
                strokeWidth="1.8"
                d="M3.5 5.2Q12 1.8 20.5 5.2"
              />
              {/* Open eye contour */}
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.75"
                d="M1.5 14Q12 6.2 22.5 14Q12 21.8 1.5 14Z"
              />
              {/* Cursor-tracking iris */}
              <circle
                cx={12 + pupil.x * 0.45}
                cy={14 + pupil.y * 0.45}
                r="3.9"
                stroke="currentColor"
                strokeWidth="1.45"
                fill="none"
              />
              {/* Cursor-tracking pupil */}
              <circle
                cx={12 + pupil.x}
                cy={14 + pupil.y}
                r="1.9"
                fill="currentColor"
                stroke="none"
              />
            </svg>
          ) : (
            <svg aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              className="h-6 w-6"
            >
              {/* Relaxed eyebrow */}
              <path
                strokeLinecap="round"
                strokeWidth="1.8"
                d="M3.5 6.8Q12 3.6 20.5 6.8"
              />
              {/* Closed eyelid */}
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.85"
                d="M1.8 13.4Q12 20.4 22.2 13.4"
              />
              {/* Downward eyelashes */}
              <path
                strokeLinecap="round"
                strokeWidth="1.55"
                d="M5.8 16.1L4.3 18.8M9.8 17.6L9.1 20.6M14.2 17.6L14.9 20.6M18.2 16.1L19.7 18.8"
              />
            </svg>
          )}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
