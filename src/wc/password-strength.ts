/**
 * Password strength for <talos-password-field>: a 0-4 score of the typed
 * text and the band its meter draws in.
 */
import type { Band } from "./bands";

/** Passwords shorter than this score 0 whatever they contain. */
const MIN_LENGTH = 8;

/**
 * A 0-4 strength for `text`: 0 under 8 characters, then one point each for
 * 12+ characters, 16+ characters, and three or more character classes (lower,
 * upper, digit, other), minus one for a run of 3+ repeated characters or a
 * 4-character sequence (abcd, 1234). A guide for the person typing, not a
 * policy: the server decides what it accepts.
 */
export function passwordScore(text: string): number {
  if (!text) return -1;
  if ([...text].length < MIN_LENGTH) return 0;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((re) => re.test(text)).length;
  let score = 1 + (text.length >= 12 ? 1 : 0) + (text.length >= 16 ? 1 : 0) + (classes >= 3 ? 1 : 0);
  if (/(.)\1\1/.test(text) || hasSequence(text.toLowerCase())) score -= 1;
  return Math.max(0, Math.min(4, score));
}

function hasSequence(s: string): boolean {
  for (let i = 0; i + 3 < s.length; i++) {
    const c = [0, 1, 2, 3].map((k) => s.charCodeAt(i + k));
    if (c[1] - c[0] === 1 && c[2] - c[1] === 1 && c[3] - c[2] === 1) return true;
  }
  return false;
}

/** The meter band of a score: 0-1 critical, 2 warning, 3-4 nominal. */
export const bandOfScore = (score: number): Band => (score <= 1 ? "critical" : score === 2 ? "warning" : "nominal");
