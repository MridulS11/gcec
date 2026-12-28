/** Basic client-side email format check shared across portal login forms. */
export function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
}
