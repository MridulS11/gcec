export function GcecLogo({
  variant = "light",
  portalEnd,
}: {
  variant?: "light" | "dark";
  portalEnd?: "Student End" | "Institute End" | "Admin End";
}) {
  const isDark = variant === "dark";

  return (
    <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
      <div
        className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border sm:h-10 sm:w-10 ${
          isDark
            ? "border-amber-400/35 bg-[#11294a] text-amber-400"
            : "border-amber-500/30 bg-[#0B1F3A] text-amber-400 shadow-xs dark:border-amber-400/35 dark:bg-[#11294a]"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-4 w-4 sm:h-5 sm:w-5"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8" />
          <path d="M3.6 15h16.8" />
          <path d="M12 3a14.5 14.5 0 0 0 0 18" />
          <path d="M12 3a14.5 14.5 0 0 1 0 18" />
        </svg>
        <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-2 border-white bg-amber-500 sm:h-2.5 sm:w-2.5 dark:border-[#0B1F3A]" />
      </div>
      <div className="min-w-0">
        <p
          className={`truncate text-[9px] font-bold uppercase tracking-[0.1em] sm:text-[10px] sm:tracking-[0.14em] ${
            isDark ? "text-amber-400" : "text-amber-700"
          }`}
        >
          Global Cultural Exchange Council
        </p>
        <p
          className={`truncate text-sm font-bold tracking-tight sm:text-lg ${
            isDark ? "text-white" : "text-[#0B1F3A]"
          }`}
        >
          A2A Scholarship Portal
          {portalEnd ? (
            <span
              className={`font-semibold ${
                isDark ? "text-amber-300" : "text-amber-700"
              }`}
            >
              {" "}
              - {portalEnd}
            </span>
          ) : null}
        </p>
      </div>
    </div>
  );
}
