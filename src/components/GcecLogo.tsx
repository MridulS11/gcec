export function GcecLogo({
  variant = "light",
}: {
  variant?: "light" | "dark";
}) {
  const isDark = variant === "dark";

  return (
    <div className="flex items-center gap-3">
      <div
        className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
          isDark
            ? "border-amber-400/30 bg-[#102a4c] text-amber-400"
            : "border-amber-500/30 bg-[#0B1F3A] text-amber-400 shadow-xs"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8" />
          <path d="M3.6 15h16.8" />
          <path d="M12 3a14.5 14.5 0 0 0 0 18" />
          <path d="M12 3a14.5 14.5 0 0 1 0 18" />
        </svg>
        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-amber-500" />
      </div>
      <div>
        <p
          className={`text-[10px] font-bold uppercase tracking-[0.14em] ${
            isDark ? "text-amber-400" : "text-amber-700"
          }`}
        >
          Global Cultural Exchange Council
        </p>
        <p
          className={`text-base font-bold tracking-tight sm:text-lg ${
            isDark ? "text-white" : "text-[#0B1F3A]"
          }`}
        >
          A2A Scholarship Portal
        </p>
      </div>
    </div>
  );
}
