"use client";

import { useId, useMemo, useState } from "react";
import { AppSelect } from "@/components/ui/app-select";
import { payCurrency } from "@/lib/plan/currency";
import { cleanPayText, parsePayAmount, payInputText } from "@/lib/plan/pay-amount";
import type { PlanSalaryFloor } from "@/lib/plan/types";
import { FieldLabel, planInput } from "./fields";

/** Every currency the browser knows, by code. */
function currencyOptions(current: string) {
  const codes = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("currency") : ["AUD", "CAD", "EUR", "GBP", "INR", "SGD", "USD"];
  const names = new Intl.DisplayNames(["en"], { type: "currency" });
  return [...new Set([current, ...codes])].map((code) => ({ value: code, label: code, description: names.of(code) }));
}

export function SalaryField({
  value,
  place,
  resumeLocation,
  onChange,
}: {
  value: PlanSalaryFloor | null;
  /** Where they want to work. Its currency is used until there is an amount. */
  place: string | undefined;
  /** Used when the place has no currency, such as "Remote". */
  resumeLocation: string;
  onChange: (value: PlanSalaryFloor | null) => void;
}) {
  const id = useId();
  const [amount, setAmount] = useState(payInputText(value?.amount));
  /** Chosen by hand, so it stays while the amount is empty and when the place changes. */
  const [picked, setPicked] = useState<string | null>(null);
  const { currency, offer } = payCurrency({ saved: value?.currency ?? null, picked, place, resumeLocation });
  const [period, setPeriod] = useState<PlanSalaryFloor["period"]>(value?.period ?? "month");
  const options = useMemo(() => currencyOptions(currency), [currency]);

  const save = (next: { amount?: string; currency?: string; period?: PlanSalaryFloor["period"] }) => {
    const n = parsePayAmount(next.amount ?? amount);
    onChange(n > 0 ? { amount: n, currency: next.currency ?? currency, period: next.period ?? period } : null);
  };

  return (
    <div className="space-y-2">
      <FieldLabel htmlFor={id} hint="A job that says it pays less counts as breaking a limit. Leave empty for no lowest pay.">
        Lowest pay you&apos;d accept
      </FieldLabel>
      <div className="flex flex-wrap gap-2">
        <AppSelect
          value={currency}
          onValueChange={(v) => {
            setPicked(v);
            save({ currency: v });
          }}
          options={options}
          aria-label="Currency"
          className="w-24"
        />
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(e) => {
            const text = cleanPayText(e.target.value);
            setAmount(text);
            save({ amount: text });
          }}
          // Shows the amount as it was understood: "1.250,5" becomes "1250.50".
          onBlur={() => setAmount(payInputText(parsePayAmount(amount)))}
          placeholder="No limit"
          className={`${planInput} h-10 w-36`}
        />
        <AppSelect
          value={period}
          onValueChange={(v) => {
            const next = v === "year" ? "year" : "month";
            setPeriod(next);
            save({ period: next });
          }}
          options={[
            { value: "month", label: "a month" },
            { value: "year", label: "a year" },
          ]}
          aria-label="Pay period"
          className="w-28"
        />
      </div>
      {offer && (
        <p className="text-xs text-muted-foreground">
          Jobs that pay in another currency aren&apos;t checked.{" "}
          <button
            type="button"
            onClick={() => {
              setPicked(null);
              save({ currency: offer });
            }}
            className="-my-2 inline-flex py-2 font-semibold text-primary hover:underline cursor-pointer"
          >
            Use {offer}
          </button>
        </p>
      )}
    </div>
  );
}
