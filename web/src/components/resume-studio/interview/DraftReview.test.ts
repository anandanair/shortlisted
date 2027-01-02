import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DraftLine } from "@/lib/resume-interview/types";
import type { Resume } from "@/types";
import { DraftReview } from "./DraftReview";

const line = (id: string, kind: DraftLine["kind"], text: string, more: Partial<DraftLine> = {}): DraftLine => ({
  id, kind, old: [], written: text, text, on: true, marks: [], skill: false, ...more,
});
const html = (lines: DraftLine[], isNew = false, skills = ["Excel"]) =>
  renderToStaticMarkup(createElement(DraftReview, { lines, isNew, resume: { skills } as unknown as Resume, onChange: () => {} }));

describe("the draft on screen", () => {
  it("shows text to read, not fields, and what each bullet replaces", () => {
    const page = html([
      line("b0", "bullet", "Kept records for two wards.", { old: ["Kept records."] }),
      line("b1", "bullet", "Trained clerks."),
      line("b2", "bullet", "Ordered supplies.", { old: ["Ordered supplies."] }),
    ]);
    expect(page).not.toContain("<textarea");
    expect(page).toContain("1 changed, 1 new");
    expect(page).toMatch(/line-through[^>]*>Kept records\./);
    expect(page).toContain("Keep the old one");
    expect(page).toContain("1 bullet stays the same");
    expect(page).toContain('aria-label="Leave out bullet 2"');
  });

  it("keeps a bullet that is left out on the screen, struck through, with a way back", () => {
    const page = html([line("b0", "bullet", "Trained clerks.", { on: false })]);
    expect(page).toMatch(/line-through[^>]*>.*Trained clerks\./);
    expect(page).toContain('aria-label="Bring back bullet 1"');
    expect(page).not.toContain('aria-label="Edit bullet 1"');
  });

  it("goes back to the old bullet, which is then no longer struck through", () => {
    const page = html([line("b0", "bullet", "Kept records for two wards.", { old: ["Kept records."], on: false })]);
    expect(page).not.toMatch(/line-through[^>]*>Kept records\.</);
    expect(page).toMatch(/line-through[^>]*>Kept records for two wards\./);
    expect(page).toContain("Use the new text");
  });

  it("shows no button for a tool whose name was emptied in an older draft", () => {
    expect(html([line("t0", "tool", " ")])).not.toContain("aria-pressed");
  });

  it("opens the notes only when one needs checking", () => {
    const note = line("n0", "note", "Trained 6 people.");
    expect(html([note])).not.toMatch(/<details[^>]* open/);
    const marked = html([{ ...note, marks: [{ kind: "number", value: "6" }] }]);
    expect(marked).toMatch(/<details[^>]* open/);
    expect(marked).toContain("mention 6. Is that right?");
  });

  it("warns about a tool nobody mentioned until it is left out", () => {
    const tool = line("t0", "tool", "Tableau", { marks: [{ kind: "name", value: "Tableau" }] });
    expect(html([tool])).toContain("mention Tableau");
    expect(html([{ ...tool, on: false }])).not.toContain("mention Tableau");
  });

  it("offers the skills only for tools that aren't in them", () => {
    expect(html([line("t0", "tool", "Epic")])).toContain("to my skills");
    expect(html([line("t0", "tool", "excel")])).not.toContain("to my skills");
  });
});
