import { afterEach, expect, it, vi } from "vitest";
import { identify } from "@/lib/resume-interview/entry";
import { newInterview } from "@/lib/resume-interview/interview";
import type { Resume } from "@/types";
import { goOn, justAsked, removeInterview } from "./store";

const resume = { skills: [], experience: [{ job_title: "Ward clerk", company: "City Hospital", bullets: ["Kept records."] }], projects: [] } as unknown as Resume;
const interview = { ...newInterview("a", identify(resume.experience[0], "experience")), started: true };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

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

it("knows a second press of a double click from a later one, also when the call failed at once", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async () => Response.json({ error: "No key." }, { status: 502 }));
  expect(justAsked("b")).toBe(false);
  await goOn({ ...interview, id: "b" }, resume, "ask");
  vi.advanceTimersByTime(500);
  expect(justAsked("b")).toBe(true);
  expect(justAsked("another")).toBe(false);
  vi.advanceTimersByTime(200);
  expect(justAsked("b")).toBe(false);
});
