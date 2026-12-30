import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SendDecision } from "@/lib/sorter/google";
import { GOOGLE_PACE, Pacer } from "@/lib/sorter/pacing";
import type { Claim } from "./claims";
import { checkMeaning, CheckUnavailableError, googleChecker, loadCheckers, mainAiChecker, type MeaningChecker } from "./meaning";

const claim = (text: string): Claim => ({ itemId: "experience.0.bullets.0", text, sources: [{ id: "job_1.b1", kind: "bullet", text: "Helped with audits." }] });
const claims = [claim("Assisted with audits."), claim("Led audits.")];

beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("the main AI as checker", () => {
  const check = (answer: unknown) => mainAiChecker({ call: async () => (typeof answer === "string" ? answer : JSON.stringify(answer)) }).check(claims);

  it("accepts a line only when nothing was added", async () => {
    const lines = [{ line: 1, added: "", backed: 95 }, { line: 2, added: "led", backed: 90 }];
    expect(await check({ lines })).toEqual([{ sure: 0.95, ok: true }, { sure: 0.9, ok: false, added: "led" }]);
  });

  it.each([
    ["left out", [{ line: 1, added: "", backed: 95 }]],
    ["without a number", [{ line: 1, added: "", backed: 95 }, { line: 2, added: "" }]],
    ["with an impossible number", [{ line: 1, added: "", backed: 95 }, { line: 2, added: "", backed: 900 }]],
  ])("never accepts a line that was %s", async (_name, lines) => {
    expect((await check({ lines })).map((v) => v.ok)).toEqual([true, false]);
  });

  it("can't check with an unreadable answer", async () => {
    await expect(check("Looks good to me!")).rejects.toThrow(CheckUnavailableError);
  });

  it("shows the AI only the lines and their sources", async () => {
    const call = vi.fn(async (_options: { prompt?: string }) => JSON.stringify({ lines: [] }));
    await mainAiChecker({ call }).check(claims);
    expect(call.mock.calls[0][0].prompt).toContain("SOURCE LINES:\n- Helped with audits.\nREWRITTEN LINE:\nLed audits.");
  });
});

describe("choosing a checker", () => {
  const good: MeaningChecker = { id: "main", check: async (c) => c.map(() => ({ sure: 1, ok: true })) };
  const bad: MeaningChecker = { id: "google", check: () => Promise.reject(new Error("busy")) };

  it("goes on to the next one, and says so when none works", async () => {
    expect((await checkMeaning(claims, [bad, good])).by).toBe("main");
    await expect(checkMeaning(claims, [bad])).rejects.toThrow(CheckUnavailableError);
    await expect(checkMeaning(claims, [])).rejects.toThrow(CheckUnavailableError);
    expect(await checkMeaning([], [bad])).toEqual({ verdicts: [], by: null });
  });

  it("takes Google first, unless the user sorts with the main AI", () => {
    const main = { llm_provider: "openai", llm_model: "m", llm_api_key: "k" };
    const ids = (settings: object) => loadCheckers({ ...main, ...settings } as Parameters<typeof loadCheckers>[0]).map((c) => c.id);
    expect(ids({ sorter_provider: "google", sorter_api_key: "g" })).toEqual(["google", "main"]);
    expect(ids({ sorter_provider: "main", sorter_api_key: "g" })).toEqual(["main"]);
  });
});

describe("Google as checker", () => {
  const check = (answers: object) => {
    const send = vi.fn(async () => ({ answers })) as unknown as SendDecision;
    return googleChecker("key", { send, pacer: new Pacer(GOOGLE_PACE), tryAgain: false }).check(claims);
  };

  it("accepts only sure answers, and never a missing one", async () => {
    expect((await check({ l1: { type: "noul", noul: 0.9 }, l2: { type: "noul", noul: 0.3 } })).map((v) => v.ok)).toEqual([true, false]);
    expect((await check({ l1: { type: "noul", noul: 0.9 } })).map((v) => v.ok)).toEqual([true, false]);
  });

  it("can't check when no answer can be read", async () => {
    await expect(check({})).rejects.toThrow(CheckUnavailableError);
  });
});
