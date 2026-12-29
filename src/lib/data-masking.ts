/**
 * Masks passport or government ID values for list/table displays (#91),
 * keeping only the last 4 characters visible (e.g. `****1234`).
 */
export function maskPassportOrId(raw?: string | null): string {
  const val = raw?.trim();
  if (!val) return "";
  if (val.length <= 4) return "****";
  return `${"*".repeat(Math.min(6, val.length - 4))}${val.slice(-4)}`;
}

/**
 * Masks phone numbers for list/table displays (#91), preserving an optional
 * country dial code prefix and the last 4 digits (e.g. `+91 ******1234`).
 */
export function maskPhone(raw?: string | null): string {
  const val = raw?.trim();
  if (!val) return "";
  const dialMatch = /^(\+\d{1,3}[\s-]?)(.*)$/.exec(val);
  const prefix = dialMatch ? dialMatch[1] : "";
  const restDigits = (dialMatch ? dialMatch[2] : val).replace(/\D/g, "");
  if (restDigits.length <= 4) return `${prefix}****`;
  const maskedCount = Math.min(8, Math.max(4, restDigits.length - 4));
  return `${prefix}${"*".repeat(maskedCount)}${restDigits.slice(-4)}`;
}
