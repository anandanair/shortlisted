import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emptyPlan } from "@/lib/plan/types";
import { ListField } from "./fields";
import { DetailsDiff } from "./PlanDiff";

const WORD = "Abcdefghij".repeat(6);

/** The classes of the elements that hold the long word as their text. */
const classesAround = (element: ReactElement) =>
  [...renderToStaticMarkup(element).matchAll(new RegExp(`<\\w+([^>]*)>${WORD}<`, "g"))].map((m) => m[1]);

// Only wrap-anywhere lets a column get narrower than its longest word. With break-words the
// page gets wider than a phone.
describe("a long word without spaces", () => {
  it.each([
    ["a list", undefined],
    ["a list with a first item", () => {}],
  ])("wraps in %s", (_name, onMakeFirst) => {
    const found = classesAround(
      createElement(ListField, { label: "Skills", items: ["SAP", WORD], onChange: () => {}, placeholder: "", onMakeFirst })
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("wrap-anywhere");
  });

  it("wraps in a suggested plan", () => {
    const before = emptyPlan();
    const after = {
      ...before,
      avoidSkills: [WORD],
      directions: [{ id: "a", name: WORD, priority: "main" as const, enabled: true, reason: "", terms: [WORD], remoteTags: [] }],
    };
    const found = classesAround(createElement(DetailsDiff, { before, after }));
    expect(found).toHaveLength(3);
    for (const classes of found) expect(classes).toContain("wrap-anywhere");
  });
});
