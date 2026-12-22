// Text sanitizers used before data is stored or returned to clients.
// React escapes output by default; these helpers add a second layer of defense
// against stored XSS and control-character tricks.

// Control characters except whitespace we normalize later. ZWNJ (\u200C) and
// ZWJ (\u200D) are kept because Persian text uses them.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const BIDI_OVERRIDES = /[\u202A-\u202E\u2066-\u2069]/g;

/**
 * Normalizes user text: NFKC normalization, removes control characters and
 * angle brackets, collapses whitespace and trims. The result contains no HTML.
 */
export function sanitizePlainText(input: string, maxLength: number): string {
  const cleaned = input
    .normalize("NFKC")
    .replace(CONTROL_CHARS, "")
    .replace(BIDI_OVERRIDES, "")
    .replace(/[<>]/g, "")
    .replace(/[ \t\r\n\f\v]+/g, " ")
    .trim();
  return cleaned.slice(0, maxLength);
}

/**
 * Sanitizes chat text while keeping line breaks. Removes HTML angle brackets,
 * control characters and bidi overrides so the stored text can never contain
 * markup. React escapes the text again when it is rendered.
 */
export function sanitizeChatText(
  input: string,
  maxLength: number = Number.MAX_SAFE_INTEGER,
): string {
  const cleaned = input
    .normalize("NFKC")
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARS, "")
    .replace(BIDI_OVERRIDES, "")
    .replace(/[<>]/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned.slice(0, maxLength);
}
