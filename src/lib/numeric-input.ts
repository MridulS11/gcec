export function sanitizeDecimalInput(raw: string): string {
  return raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
}

export function sanitizeIntegerInput(raw: string): string {
  return raw.replace(/[^0-9]/g, "");
}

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
