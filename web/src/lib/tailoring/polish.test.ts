import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Resume } from "@/types";
import type { MeaningChecker } from "./fact-check/meaning";

const { callLLM } = vi.hoisted(() => ({ callLLM: vi.fn() }));
vi.mock("@/lib/llm/gateway", async (original) => ({ ...(await original<object>()), callLLM }));
import { polishItem, type PolishTarget } from "./polish";

const master = {
  summary: "Accountant for small companies.",
  skills: ["Excel"],
  experience: [{ company: "Harlan", job_title: "Accountant", start_date: "Jan 2020", end_date: "Jan 2024", bullets: ["Checked 300 invoices a month.", "Helped with audits."] }],
  projects: [],
} as unknown as Resume;
const job = { job_title: "Controller", company: "Hiring Co", description: "Hiring Co needs a controller." };
const checker: MeaningChecker = { id: "google", check: async (claims) => claims.map((c) => ({ sure: 1, ok: !/\bled\b/i.test(c.text) })) };
const bullets = ["Checked 300 invoices a month.", "Helped with audits.", "Closed the books in 4 days."];
const harlan: PolishTarget = { targetType: "experience", company: "Harlan", jobTitle: "Accountant", bullets };

const polish = (target: PolishTarget, answer: object, checkers = [checker]) => {
  callLLM.mockResolvedValueOnce(JSON.stringify(answer));
  return polishItem(master, target, { action: "shorten" }, job, null, { checkers });
};
beforeEach(() => void callLLM.mockReset());

describe("the AI buttons in the editor", () => {
  it("keeps the current text of lines that say too much", async () => {
    const answer = { bullets: [{ text: "Checked 900 invoices monthly.", from: ["job_1.b1"] }, "Led audits.", "Closed books in 4 days."] };
    expect(await polish(harlan, answer)).toEqual({ bullets: [bullets[0], bullets[1], "Closed books in 4 days."], keptLines: 2 });
  });

  it("shows the AI the piece's own lines and what the user typed, without the hiring company", async () => {
    await polish(harlan, { bullets });
    const { prompt } = callLLM.mock.calls[0][0];
    expect(prompt).toContain("Closed the books in 4 days.");
    expect(prompt).not.toContain("Hiring Co");
  });

  it("works for an entry the user added by hand", async () => {
    const own: PolishTarget = { targetType: "project", name: "Ledger tool", bullets: ["Moved 14 ledgers to Xero."] };
    expect(await polish(own, { bullets: ["Moved 14 ledgers into Xero."] })).toEqual({ bullets: ["Moved 14 ledgers into Xero."], keptLines: 0 });
    expect(await polish(own, { bullets: ["Moved 40 ledgers into Xero."] })).toEqual({ bullets: own.bullets, keptLines: 1 });
  });

  it("keeps the whole summary when a sentence says too much", async () => {
    const summary: PolishTarget = { targetType: "summary", text: "Accountant for small companies." };
    expect(await polish(summary, { summary: [{ text: "Accountant for small firms.", from: [] }, { text: "Led a team.", from: [] }] })).toEqual({ summary: summary.text, keptLines: 1 });
    expect(await polish(summary, { summary: "Accountant for small firms." })).toEqual({ summary: "Accountant for small firms.", keptLines: 0 });
  });

  it("changes nothing when the check doesn't work", async () => {
    await expect(polish(harlan, { bullets: ["Shorter."] }, [])).rejects.toThrow("couldn't be checked");
  });
});
