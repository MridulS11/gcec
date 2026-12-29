"use client";

import { useEffect, useSyncExternalStore } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

const focusables = (root: Element) =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.getClientRects().length > 0,
  );

function dialogPanel(overlay: Element): HTMLElement {
  return (overlay.querySelector('[role="dialog"]') ??
    (overlay.getAttribute("role") === "dialog"
      ? overlay
      : overlay.firstElementChild) ??
    overlay) as HTMLElement;
}

function closeButton(panel: Element) {
  return Array.from(panel.querySelectorAll<HTMLButtonElement>("button")).find(
    (button) =>
      !button.disabled &&
      /^(close|cancel|skip|×|✕)/i.test(
        (button.getAttribute("aria-label") ?? button.textContent ?? "").trim(),
      ),
  );
}

/** Marks the current tab, page and sidebar entry for assistive technology. */
function exposeState() {
  document.querySelectorAll(".ui-tabs > button").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.matches(".bg-white, .bg-brand")),
    );
  });
  document.querySelectorAll(".ui-sidebar nav button").forEach((button) => {
    const current = button.matches(".bg-blue-50, .underline");
    if (current) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
    const submenu = button.nextElementSibling;
    if (submenu?.querySelector(".ui-submenu")) {
      button.setAttribute(
        "aria-expanded",
        String(submenu.getAttribute("aria-hidden") !== "true"),
      );
    }
  });
}

/**
 * Keyboard support shared by every dialog and popup: focus moves in, Tab stays
 * inside, Escape closes, and focus returns to where it was.
 */
export function A11yRuntime() {
  useEffect(() => {
    let lastFocus: HTMLElement | null = null;
    const open = new Map<Element, HTMLElement | null>();
    let titleCount = 0;

    function sync() {
      exposeState();
      const found = new Set<Element>(
        document.querySelectorAll('.ui-overlay, [role="menu"]'),
      );
      for (const [layer, opener] of open) {
        if (found.has(layer)) continue;
        open.delete(layer);
        if (opener?.isConnected) opener.focus();
      }
      for (const layer of found) {
        if (open.has(layer)) continue;
        open.set(layer, lastFocus);
        if (layer.getAttribute("role") === "menu") {
          layer.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
          continue;
        }
        const panel = dialogPanel(layer);
        panel.setAttribute("role", "dialog");
        panel.setAttribute("aria-modal", "true");
        const title = panel.querySelector("h2, h3");
        if (title && !panel.hasAttribute("aria-labelledby")) {
          title.id ||= `dialog-title-${++titleCount}`;
          panel.setAttribute("aria-labelledby", title.id);
        }
        if (!panel.contains(document.activeElement)) {
          panel.tabIndex = -1;
          (focusables(panel)[0] ?? panel).focus();
        }
      }
    }

    // Remember the control that opened a layer. Clicks are tracked too, because
    // some browsers do not focus a button when it is clicked.
    function onFocusIn(event: Event) {
      const target = (event.target as HTMLElement).closest<HTMLElement>(FOCUSABLE);
      if (target && !target.closest('.ui-overlay, [role="menu"]')) {
        lastFocus = target;
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      const layer = Array.from(open.keys()).pop();

      if (layer?.getAttribute("role") === "menu") {
        const items = focusables(layer);
        const at = items.indexOf(document.activeElement as HTMLElement);
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const step = event.key === "ArrowDown" ? 1 : -1;
          items[(at + step + items.length) % items.length]?.focus();
        }
        return;
      }

      if (layer) {
        const panel = dialogPanel(layer);
        if (event.key === "Escape") {
          closeButton(panel)?.click();
        } else if (event.key === "Tab") {
          const items = focusables(panel);
          const first = items[0];
          const last = items[items.length - 1];
          const inside = panel.contains(document.activeElement);
          if (event.shiftKey && (!inside || document.activeElement === first)) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
            event.preventDefault();
            first?.focus();
          }
        }
        return;
      }

      if (event.key === "Escape") {
        const trigger = document.querySelector<HTMLElement>(
          'header [aria-expanded="true"]',
        );
        if (trigger) {
          trigger.click();
          trigger.focus();
        }
      }
    }

    // Close a header popup once keyboard focus moves past it.
    function onKeyUp(event: KeyboardEvent) {
      if (event.key !== "Tab") return;
      document
        .querySelectorAll<HTMLElement>('header [aria-expanded="true"]')
        .forEach((trigger) => {
          if (!trigger.parentElement?.contains(document.activeElement)) {
            trigger.click();
          }
        });
    }

    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "aria-hidden"],
    });
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("click", onFocusIn, true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    sync();
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("click", onFocusIn, true);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  return <MotionToggle />;
}

const MOTION_KEY = "gcec-motion";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const isPaused = () => document.documentElement.classList.contains("ui-paused");

/** Pauses the looping decoration (slideshow, globe, planes, seal). */
function MotionToggle() {
  const paused = useSyncExternalStore(subscribe, isPaused, () => false);
  const label = paused ? "Play animations" : "Pause animations";

  function toggle() {
    const next = !isPaused();
    document.documentElement.classList.toggle("ui-paused", next);
    localStorage.setItem(MOTION_KEY, next ? "paused" : "running");
    listeners.forEach((listener) => listener());
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="ui-motion-toggle fixed bottom-3 right-3 z-40 flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 shadow-lg"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
        {paused ? <path d="M7 5v14l12-7z" /> : <path d="M7 5h4v14H7zm6 0h4v14h-4z" />}
      </svg>
    </button>
  );
}
