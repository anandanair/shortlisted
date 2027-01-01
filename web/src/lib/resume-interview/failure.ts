import { readProviderError } from "@/lib/sorter/errors";

const NOT_SET_UP = /not configured|is missing for provider|key is required/i;

/** There is nothing to write a new entry from, so the AI isn't asked to. */
export const NOTHING_TO_WRITE = "Answer a question first, so there is something to write.";

/** What went wrong with an AI call, in plain words. The provider's own text can be long and technical. */
export function failureMessage(err: unknown): string {
  if ((err as Error)?.message === NOTHING_TO_WRITE) return NOTHING_TO_WRITE;
  if (NOT_SET_UP.test((err as Error)?.message ?? "")) return "Add an AI key in Settings first.";
  switch (readProviderError(err, { google: false }).error.kind) {
    case "bad_key":
      return "The AI service didn't accept your key. Check it in Settings.";
    case "daily_limit":
      return "Your AI key has reached its limit for today. Go on tomorrow.";
    case "minute_limit":
      return "Your AI key has reached its limit for now. Try again in a few minutes.";
    default:
      return "The AI didn't give a usable answer. Try again in a moment.";
  }
}
