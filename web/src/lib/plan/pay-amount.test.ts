import { describe, expect, it } from "vitest";
import { cleanPayText, parsePayAmount, payInputText } from "./pay-amount";
import { sanitizePlan } from "./validate";

describe("parsePayAmount", () => {
  it.each([
    ["1250", 1250],
    ["12.50", 12.5],
    ["12,50", 12.5],
    ["12.", 12],
    ["12.5", 12.5],
    [".5", 0.5],
    ["0.125", 0.12],
    ["12.999", 12999], // a point before three digits separates thousands, as in "4.500"
    ["12.3456", 12.34],
    ["1,250", 1250],
    ["1.250", 1250],
    ["1,250.50", 1250.5],
    ["1.250,50", 1250.5],
    ["1 250,50", 1250.5],
    ["1'250.50", 1250.5],
    ["1,250,000", 1250000],
    ["1,250,000.75", 1250000.75],
    ["1250.500", 1250.5],
    ["12..50", 12.5],
    ["1.250.50", 1250.5],
    ["123456789012", 1234567890],
    ["", 0],
    [".", 0],
    ["0", 0],
  ])("reads %j as %d", (text, amount) => {
    expect(parsePayAmount(text)).toBe(amount);
  });
});

describe("the pay field", () => {
  it("keeps the decimal point while typing, and drops letters and signs", () => {
    expect(cleanPayText("12.")).toBe("12.");
    expect(cleanPayText("$ 1,250.50 / mo")).toBe("1,250.50  ");
    expect(cleanPayText("-5e3")).toBe("53");
  });

  it("shows the amount that was understood", () => {
    expect(payInputText(12.5)).toBe("12.50");
    expect(payInputText(1250)).toBe("1250");
    expect(payInputText(0)).toBe("");
    expect(payInputText(null)).toBe("");
  });

  it("reads back what it shows", () => {
    for (const amount of [0.5, 12.5, 1250, 1250.05, 1234567890.99]) expect(parsePayAmount(payInputText(amount))).toBe(amount);
  });
});

it("a saved plan keeps the decimals of the lowest pay", () => {
  const saved = (amount: number) => sanitizePlan({ salaryFloor: { amount, currency: "EUR", period: "month" } }).salaryFloor?.amount;
  expect(saved(12.5)).toBe(12.5);
  expect(saved(12.504)).toBe(12.5);
  expect(saved(1250)).toBe(1250);
  expect(saved(0.001)).toBeUndefined();
});
