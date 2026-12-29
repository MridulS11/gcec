export interface SectionPermission {
  view: boolean;
  manage: boolean;
}

export interface ActivitySectionPermission extends SectionPermission {
  showSensitive?: boolean;
}

/** Merges a raw JSON permission fragment into a base `{ view, manage }` entry. */
export function mergeSection(
  base: SectionPermission,
  raw: unknown,
): SectionPermission {
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const manage = typeof obj.manage === "boolean" ? obj.manage : base.manage;
  const view =
    manage || (typeof obj.view === "boolean" ? obj.view : base.view);
  return { view, manage };
}

/** Merges an Activity Log permission fragment including `showSensitive` (unchecked by default). */
export function mergeActivitySection(
  base: ActivitySectionPermission,
  raw: unknown,
): ActivitySectionPermission {
  if (!raw || typeof raw !== "object") {
    return {
      view: base.view,
      manage: base.manage,
      showSensitive: base.showSensitive ?? false,
    };
  }
  const obj = raw as Record<string, unknown>;
  const rawShowSensitive =
    typeof obj.showSensitive === "boolean"
      ? obj.showSensitive
      : (base.showSensitive ?? false);
  const manage = typeof obj.manage === "boolean" ? obj.manage : base.manage;
  const rawView = typeof obj.view === "boolean" ? obj.view : base.view;
  const view = manage || rawShowSensitive || rawView;
  const showSensitive = view ? rawShowSensitive : false;
  return { view, manage, showSensitive };
}

/** Safely extracts numeric entries from an unknown JSON array value. */
export function toNumberArray(raw: unknown): number[] {
  return Array.isArray(raw)
    ? raw.filter((item): item is number => typeof item === "number")
    : [];
}
