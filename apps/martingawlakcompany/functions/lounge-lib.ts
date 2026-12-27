/**
 * "Get Limited Updates" on /fort-pierce-cigar-lounge/: customers leave a name, email and phone number, all
 * optional, though one way to reach them is needed. Kept in the LOUNGE D1 database (migrations/lounge-updates.sql).
 * Martin reads the list at /lounge-list/ (functions/lounge-list.ts).
 */
export interface Signup { first: string; last: string; email: string; phone: string }

/** What people agree to, kept with each signup. The same words are on the page: change both together. */
export const CONSENT =
  "By signing up, you agree to get marketing emails or texts from Fort Pierce Smoke Shop & Cigar Lounge at the contacts you enter. You don't have to sign up to buy anything. Message and data rates may apply. Reply STOP to end texts.";

const text = (v: unknown, max: number): string =>
  (typeof v === "string" ? v : "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);

/** The cleaned signup, or what to tell the customer. */
export function readSignup(get: (k: string) => unknown): { signup: Signup } | { error: string } {
  const email = text(get("email"), 320).toLowerCase();
  const typed = text(get("phone"), 40);
  if (!email && !typed) return { error: "Add an email or a phone number so we can reach you." };
  if (email && !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) return { error: "That email doesn't look right. Please check it." };
  const digits = typed.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (typed && !/^[2-9]\d{9}$/.test(digits)) return { error: "That phone number doesn't look right. Please use 10 digits." };
  return { signup: { first: text(get("first_name"), 80), last: text(get("last_name"), 80), email, phone: digits } };
}

export const showPhone = (p: string): string => (p ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : "");

/** One CSV cell. A leading = + - @ is made harmless, since spreadsheets run those as formulas. */
export const csvCell = (v: string): string => `"${(/^[=+\-@]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;
