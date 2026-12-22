import faMessages from "../../../messages/fa.json";
import enMessages from "../../../messages/en.json";
import type { Locale } from "./config";

export type Messages = typeof faMessages;

// The English file must have exactly the same shape as the Persian file.
const en: Messages = enMessages;

export function getMessages(locale: Locale): Messages {
  return locale === "fa" ? faMessages : en;
}

export function formatMessage(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = vars[key];
    return value === undefined ? match : String(value);
  });
}
