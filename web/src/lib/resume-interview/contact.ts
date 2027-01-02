import { normalizeLinksList } from "@/lib/resume-sections";
import type { Resume } from "@/types";

/** Stands for what was taken out. */
export const REMOVED = "[removed]";
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const PHONE = /(?<![\p{L}\p{N}+])\+\d[\d\s().-]{6,}\d/gu;
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Takes contact details out of text on its way to the AI: any email address and international number, and the user's own. */
export function withoutContact(text: string, own: Partial<Pick<Resume, "phone" | "links">> = {}): string {
  let out = text.replace(EMAIL, REMOVED).replace(PHONE, REMOVED);
  const digits = (own.phone || "").replace(/\D/g, "");
  if (digits.length >= 7) {
    // The end of the number is what stays the same: +44 7911 123456 is also written 07911 123456.
    const end = [...digits.slice(-8)].join("[\\s().-]*");
    out = out.replace(new RegExp(`(?<!\\d)\\+?(?:\\d[\\s().-]*){0,6}${end}(?!\\d)`, "g"), REMOVED);
  }
  for (const { url } of normalizeLinksList(own.links)) {
    const address = (url || "").trim().replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
    if (address.length >= 5) out = out.replace(new RegExp(`(?:https?:\\/\\/)?(?:www\\.)?${escaped(address)}(?![\\p{L}\\p{N}-])`, "giu"), REMOVED);
  }
  return out;
}
