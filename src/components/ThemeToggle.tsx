"use client";

import { useSyncExternalStore } from "react";

const THEME_STORAGE_KEY = "gcec-theme";
const THEME_EVENT = "gcec-theme-change";

function subscribeTheme(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_EVENT, callback);
  };
}

function getThemeSnapshot(): boolean {
  return document.documentElement.classList.contains("dark");
}

function getServerSnapshot(): boolean {
  return false;
}

export function useIsDark() {
  return useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerSnapshot,
  );
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const isDark = useIsDark();

  function toggleTheme(event: React.MouseEvent<HTMLButtonElement>) {
    const root = document.documentElement;
    const apply = () => {
      const nextDark = !root.classList.contains("dark");
      if (nextDark) {
        root.classList.add("dark");
        localStorage.setItem(THEME_STORAGE_KEY, "dark");
      } else {
        root.classList.remove("dark");
        localStorage.setItem(THEME_STORAGE_KEY, "light");
      }
      window.dispatchEvent(new Event(THEME_EVENT));
    };

    if (
      !document.startViewTransition ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      apply();
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    root.style.setProperty("--theme-x", `${box.left + box.width / 2}px`);
    root.style.setProperty("--theme-y", `${box.top + box.height / 2}px`);
    root.classList.add("theme-switching");
    void document
      .startViewTransition(apply)
      .finished.finally(() => root.classList.remove("theme-switching"));
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={isDark}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={`theme-toggle ui-theme-button inline-flex items-center justify-center gap-1.5 rounded-sm border border-slate-300/90 bg-transparent text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100/80 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/10 ${
        compact ? "h-9 w-9 p-0" : "min-h-[38px] px-3.5"
      }`}
    >
      <span aria-hidden="true" className="ui-theme-icons">
        <svg aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="ui-sun h-4 w-4 text-amber-300"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
        <svg aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="ui-moon h-4 w-4 text-slate-600"
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      </span>
      {!compact && (
        <span className="hidden sm:inline">
          {isDark ? "Light mode" : "Dark mode"}
        </span>
      )}
    </button>
  );
}
