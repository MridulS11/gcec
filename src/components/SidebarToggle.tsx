"use client";

import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const isHidden = () =>
  document.documentElement.classList.contains("ui-sidebar-hidden");

/** Shows or hides the portal sidebar; the choice is remembered. */
export function SidebarToggle() {
  const hidden = useSyncExternalStore(subscribe, isHidden, () => false);
  const label = hidden ? "Show sidebar" : "Hide sidebar";

  function toggle() {
    const next = !isHidden();
    document.documentElement.classList.toggle("ui-sidebar-hidden", next);
    localStorage.setItem("gcec-sidebar", next ? "hidden" : "shown");
    listeners.forEach((listener) => listener());
  }

  return (
    <div className="ui-sidebar-rail">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={!hidden}
        title={label}
        className="ui-sidebar-toggle border-slate-200 bg-white text-slate-500"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" />
        </svg>
        <span>{label}</span>
      </button>
    </div>
  );
}
