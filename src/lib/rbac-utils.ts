export interface SectionPermission {
  view: boolean;
  manage: boolean;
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

/** Safely extracts numeric entries from an unknown JSON array value. */
export function toNumberArray(raw: unknown): number[] {
  return Array.isArray(raw)
    ? raw.filter((item): item is number => typeof item === "number")
    : [];
}
