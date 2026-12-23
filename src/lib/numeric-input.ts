/** Strips non-numeric characters except a single decimal point (for plain text decimal inputs). */
export function sanitizeDecimalInput(raw: string): string {
  return raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
}

/** Strips all non-digit characters (for integer-only inputs like years). */
export function sanitizeIntegerInput(raw: string): string {
  return raw.replace(/[^0-9]/g, "");
}

/** Sanitizes a decimal input string and clamps values above `max`. */
export function clampNumericString(
  raw: string,
  max: number,
): { value: string; exceeded: boolean } {
  const cleaned = sanitizeDecimalInput(raw);
  if (cleaned === "" || cleaned === ".") {
    return { value: cleaned, exceeded: false };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { value: "", exceeded: false };
  }
  if (num > max) {
    return { value: String(max), exceeded: true };
  }
  return { value: cleaned, exceeded: false };
}
