/** Digits before the decimal point; more are cut off. */
const MAX_DIGITS = 10;

/** What may stand in the pay field: digits and the marks people put between them. */
export const cleanPayText = (text: string): string => text.replace(/[^\d.,'’\s]/g, "").trimStart().slice(0, 20);

/**
 * The amount in a typed text, or 0 when there is none. People write 1250.50, 1,250.50, 1.250,50
 * and 1 250,50, so the last point or comma starts the decimals, unless it only separates
 * thousands ("1,250").
 */
export function parsePayAmount(text: string): number {
  const typed = text.replace(/[^\d.,]/g, "").replace(/[.,]+$/, "");
  const last = Math.max(typed.lastIndexOf("."), typed.lastIndexOf(","));
  const digits = (part: string) => part.replace(/\D/g, "");
  // The same mark twice, the last before three digits, separates thousands: "1,250,000". But "12..50" is a slip for 12.50.
  const isRepeated = typed.indexOf(typed[last]) !== last && /[.,]\d{3}$/.test(typed);
  const isThousands = last < 0 || isRepeated || /^[1-9]\d{0,2}[.,]\d{3}$/.test(typed);
  const whole = digits(isThousands ? typed : typed.slice(0, last)).slice(0, MAX_DIGITS);
  const cents = isThousands ? "" : digits(typed.slice(last)).slice(0, 2);
  return Number(`${whole || 0}.${cents || 0}`);
}

/** An amount as the pay field shows it: 1250, or 12.50 with decimals. Empty when there is none. */
export const payInputText = (amount: number | null | undefined): string =>
  !amount ? "" : Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
