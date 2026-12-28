/** Returns true when a value looks like a URL or pending storage reference. */
export function isUrlLike(val: string | undefined | null): boolean {
  if (!val) return false;
  return /^(https?:\/\/|pending-storage:\/\/|data:)/i.test(val.trim());
}

/** Splits a comma-separated subject string into trimmed non-empty labels. */
export function splitSubjectList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
