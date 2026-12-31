import { afterEach, expect, it, vi } from "vitest";
import { identify } from "@/lib/resume-interview/entry";
import { newInterview } from "@/lib/resume-interview/interview";
import type { Resume } from "@/types";
import { goOn, removeInterview } from "./store";

const resume = { skills: [], experience: [{ job_title: "Ward clerk", company: "City Hospital", bullets: ["Kept records."] }], projects: [] } as unknown as Resume;
const interview = { ...newInterview("a", identify(resume.experience[0], "experience")), started: true };

afterEach(() => vi.unstubAllGlobals());

it("gives the reason when the call fails", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ error: "No key." }, { status: 502 }));
  expect(await goOn(interview, resume, "ask")).toBe("No key.");
});

it("says nothing when the interview was thrown away before the call failed", async () => {
  vi.stubGlobal("fetch", async () => {
    removeInterview("a");
    return Response.json({ error: "No key." }, { status: 502 });
  });
  // A reason would make the dialog put its draft back.
  expect(await goOn(interview, resume, "draft")).toBeNull();
});
