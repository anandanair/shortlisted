import { describe, expect, it } from "vitest";
import type { InterviewTurn } from "@/lib/plan/interview/types";
import type { Experience, Project, Resume } from "@/types";
import { nextStep, readRequest, sourcesOf } from "./ask";
import { withoutContact } from "./contact";
import { applyDraft, bulletChange, bulletSummary, changesEntry, isCurrent, keptText, makeDraft, openMarks, toolsForSkills, withSkills } from "./draft";
import { EMPTY_FORM, entryBullets, entryFromForm, findEntry, identify, placeOf } from "./entry";
import { failureMessage, NOTHING_TO_WRITE } from "./failure";
import { isWorthKeeping, newEntryInterview, newInterview, readInterviews, stageOf, withAnswer } from "./interview";
import { buildRequest } from "./request";
import { LIMITS, MAX_QUESTIONS, type DraftLine, type EntryKind, type InterviewRequest, type NewEntryForm, type ResumeInterview, type WrittenDraft } from "./types";

const job = (more: Partial<Experience> = {}): Experience => ({
  job_title: "Ward clerk",
  company: "City Hospital",
  location: "Leeds",
  start_date: "2021",
  end_date: "2023",
  technologies: ["Excel"],
  bullets: ["Helped with patient records.", "Answered 40 calls a day.", "Ordered supplies."],
  description: "Helped with patient records.\nAnswered 40 calls a day.\nOrdered supplies.",
  context_notes: "Night shifts.",
  ...more,
});
const project: Project = { name: "Rota", role: "Maker", date: "2022", technologies: null, bullets: ["Built a rota sheet."], description: null, done_at: { company: "City Hospital", job_title: "Ward clerk" } };
const resume = (more: Partial<Resume> = {}): Resume =>
  ({
    name: "Ann Lee",
    email: "ann@lee.com",
    phone: "+44 7911 123456",
    location: "Leeds",
    summary: "",
    skills: ["Excel"],
    experience: [job(), job({ job_title: "Porter", company: "Old Mill", start_date: "2019", bullets: ["Moved patients safely."], context_notes: "" })],
    projects: [project],
    education: [],
    certifications: [],
    languages: [],
    links: { linkedin: "https://linkedin.com/in/annlee", github: "", portfolio: "" },
    ...more,
  }) as unknown as Resume;

const q = (text: string, options: string[] = []) => ({ reaction: "", text, help: "", multiple: false, options });
const turn = (text: string, answer: string): InterviewTurn => ({ question: q(text), answer: { choices: [], text: answer, skipped: !answer } });
const interview = (r: Resume, more: Partial<ResumeInterview> = {}, kind: EntryKind = "experience", index = 0): ResumeInterview => ({
  ...newInterview("a", identify((kind === "experience" ? r.experience : r.projects)[index], kind)),
  started: true,
  ...more,
});
const request = (more: Partial<ResumeInterview> = {}, wanted: "ask" | "draft" = "ask"): InterviewRequest => {
  const r = resume();
  return buildRequest(r, 0, interview(r, more), wanted)!;
};

const noDraft = { bullets: [], tools: [], notes: [] };
const asks = (text: string) => ({ type: "question", question: q(text), draft: noDraft });
const writes = (draft: object) => ({ type: "draft", question: q(""), draft: { ...noDraft, ...draft } });
const ai = (...answers: (object | string)[]) => {
  const prompts: string[] = [];
  const llm = async ({ prompt }: { prompt: string }) => {
    prompts.push(prompt);
    const next = answers.shift();
    if (next === undefined) throw new Error("The AI was asked more often than expected");
    return typeof next === "string" ? next : JSON.stringify(next);
  };
  return { llm, prompts };
};

describe("asking", () => {
  it("asks on, and gives the AI the entry, the wish, the material and the answers", async () => {
    const { llm, prompts } = ai(asks("How many patients?"));
    const input = request({ goal: "Make it less vague", material: "We moved to Epic.", turns: [turn("What did you do?", "Kept the records")] });
    expect(await nextStep(input, llm)).toMatchObject({ question: { text: "How many patients?" } });
    for (const text of ["Ward clerk, City Hospital, Leeds. 2021 - 2023", "2. Answered 40 calls a day.", "Night shifts.", "Make it less vague", "We moved to Epic.", "Kept the records", "Moved patients safely."]) {
      expect(prompts[0]).toContain(text);
    }
  });

  it(`stops after ${MAX_QUESTIONS} questions, even when the AI wants to ask on`, async () => {
    const turns = Array.from({ length: MAX_QUESTIONS }, (_, i) => turn(`Question ${i}?`, "Yes"));
    const last = ai(asks("One more?"));
    expect(await nextStep(request({ turns: turns.slice(1) }), last.llm)).toHaveProperty("question");

    const { llm, prompts } = ai({ ...asks("One more?"), draft: { ...noDraft, notes: ["A fact"] } });
    expect(await nextStep(request({ turns }), llm)).toHaveProperty("draft");
    expect(prompts[0]).toContain("Don't ask anything else");
  });

  it("asks for options after a question without them", async () => {
    const withOptions: InterviewTurn = { question: q("Who used it?", ["Nurses", "Porters"]), answer: { choices: ["Nurses"], text: "", skipped: false } };
    const nudge = "Your last question had no options";
    const draft = writes({ bullets: [{ text: "Kept the records.", from: [1] }] });
    const { llm, prompts } = ai(asks("A?"), asks("B?"), asks("C?"), draft, draft);
    await nextStep(request({ turns: [withOptions, turn("What was hard?", "")] }), llm);
    expect(prompts[0]).toContain("1. Asked: Who used it?");
    expect(prompts[0]).toContain("2. Asked (without options): What was hard?");
    expect(prompts[0]).toContain(nudge);
    expect(prompts[0]).toContain("If you ask another one"); // it may still write the draft instead
    await nextStep(request({ turns: [turn("What was hard?", "The rota"), withOptions] }), llm);
    expect(prompts[1]).not.toContain(nudge);
    await nextStep(request(), llm);
    expect(prompts[2]).not.toContain(nudge);
    await nextStep(request({ turns: [turn("What was hard?", "The rota")] }, "draft"), llm);
    expect(prompts[3]).not.toContain(nudge);
    await nextStep(request({ turns: [turn("What was hard?", "The rota")], corrections: ["Shorter"] }), llm);
    expect(prompts[4]).not.toContain(nudge);
  });

  it("tells the AI to leave the person out of the bullets", async () => {
    const { llm, prompts } = ai(asks("A?"));
    await nextStep(request(), llm);
    expect(prompts[0]).toContain('never "he", "she", "they" or "them" for the person whose resume this is');
  });

  it("writes the draft when the AI repeats itself or the user wants it now", async () => {
    const repeated = ai(asks("what did you do"), writes({ bullets: [{ text: "Kept records.", from: [1] }] }));
    expect(await nextStep(request({ turns: [turn("What did you do?", "")] }), repeated.llm)).toHaveProperty("draft");
    expect(repeated.prompts).toHaveLength(2);

    const now = ai(writes({ bullets: [{ text: "Kept records.", from: [1] }] }));
    await nextStep(request({}, "draft"), now.llm);
    expect(now.prompts[0]).toContain("Don't ask anything else");
  });

  it("gives an error for an answer it can't use, so the user can try again", async () => {
    for (const answer of ["", "Sorry, I can't.", asks(""), writes({})]) await expect(nextStep(request(), ai(answer).llm)).rejects.toThrow("couldn't be read");
  });

  it("reads what the browser sends, and refuses a request without an entry", () => {
    expect(readRequest({})).toBeNull();
    const sent = request({ goal: "x", turns: [turn("A?", "b")] });
    expect(readRequest(JSON.parse(JSON.stringify(sent)))).toEqual(sent);
    expect(readRequest({ ...sent, material: "x".repeat(LIMITS.material + 5) })?.material).toHaveLength(LIMITS.material);
  });

  it("shows the AI its last draft and what was wrong with it", async () => {
    const r = resume();
    const draft = makeDraft(r, "experience", 0, { bullets: [{ text: "Kept 90 records.", from: [1], marks: [{ kind: "number", value: "90" }] }], tools: [], notes: [{ text: "Busy ward", marks: [] }] })!;
    draft.lines = draft.lines.map((l) => (l.kind === "note" ? { ...l, on: false } : l.written.includes("90") ? { ...l, text: "Kept 90 records in Epic." } : l));
    const input = buildRequest(r, 0, interview(r, { draft, corrections: ["Shorter please"] }), "draft")!;
    // What the user typed counts as theirs. The number that is still marked doesn't.
    expect(sourcesOf(input)).toContain("records in Epic.");
    expect(sourcesOf(input)).not.toContain("90");
    const { llm, prompts } = ai(writes({ notes: ["Used Epic for 90 records"] }));
    expect(await nextStep(input, llm)).toMatchObject({ draft: { notes: [{ marks: [{ kind: "number", value: "90" }] }] } });
    expect(prompts[0]).toContain("Shorter please");
    expect(prompts[0]).toContain("- Busy ward (they don't want this)");
    expect(prompts[0]).toContain("- Ordered supplies.\n");
  });
});

describe("contact details", () => {
  it("never go to the AI, wherever they were typed", async () => {
    const secret = "ann@lee.com, 07911 123456 or +44 7911-123456, linkedin.com/in/annlee";
    const r = resume({ experience: [job({ bullets: [`Call ${secret}`], context_notes: secret }), job({ company: "B", bullets: [secret] })] });
    const input = buildRequest(r, 0, interview(r, { goal: secret, material: `Boss: boss@corp.co.uk ${secret}`, turns: [turn("Who?", secret)], corrections: [secret] }), "ask")!;
    const { llm, prompts } = ai(writes({ notes: ["Busy"] }));
    await nextStep(input, llm);
    for (const text of [JSON.stringify(input), prompts[0]]) expect(text).not.toMatch(/ann@|123456|annlee|boss@|Ann Lee/);
  });

  it("leaves other numbers alone", () => {
    const text = "Moved 2,000,000 records from 2019 to 2021, up +15% (C++20 2019-2021), saving $1,250,000.";
    expect(withoutContact(text, resume())).toBe(text);
  });
});

describe("marking what the user never gave", () => {
  const draftOf = async (draft: object, more: Partial<ResumeInterview> = {}) => {
    const reply = await nextStep(request(more, "draft"), ai(writes(draft)).llm);
    return (reply as { draft: WrittenDraft }).draft;
  };
  const values = (line: { marks: { value: string }[] }) => line.marks.map((m) => m.value);

  it("marks numbers and tools from nowhere, and leaves those from the entry, the material and the answers", async () => {
    const { bullets, tools, notes } = await draftOf(
      {
        bullets: [
          { text: "Answered 40 calls a day and cut waiting by 30%.", from: [2] },
          { text: "Moved 1,200 files to Epic with three colleagues in Salesforce.", from: [] },
        ],
        tools: ["Epic", "Tableau", "excel"],
        notes: ["Trained 6 people"],
      },
      { material: "Moved 1200 files", turns: [turn("Which system? Tableau?", "Epic, with three colleagues")] }
    );
    expect(bullets.map(values)).toEqual([["30%"], ["Salesforce"]]);
    // A tool that is only in the AI's question isn't the user's.
    expect(tools).toEqual([{ text: "Epic", marks: [] }, { text: "Tableau", marks: [{ kind: "name", value: "Tableau" }] }]);
    expect(notes.map(values)).toEqual([["6"]]);
  });

  it("drops a mark once the user changes that part", () => {
    const line = { text: "Cut waiting by 30%", marks: [{ kind: "number", value: "30%" }] } as DraftLine;
    expect(openMarks(line)).toHaveLength(1);
    expect(openMarks({ ...line, text: "Cut waiting by 20%" })).toEqual([]);
  });

  it("doesn't take a corrected number or name for the marked one", () => {
    const line = { text: "Trained 5 people in Epic", marks: [{ kind: "number", value: "5" }, { kind: "name", value: "Epic" }] } as DraftLine;
    expect(openMarks(line)).toHaveLength(2);
    for (const text of ["Trained 50 people in Epicor", "Trained 15 people", "Trained 1,5 people", "Trained 5.5 people"]) {
      expect(openMarks({ ...line, text })).toEqual([]);
      expect(keptText({ ...line, text })).toBe(text);
    }
    expect(keptText({ ...line, text: "Trained 5 people in 15 days" })).not.toMatch(/\b5\b/);
    expect(keptText({ ...line, text: "Trained 5 people in 15 days" })).toContain("15 days");
    expect(openMarks({ text: "Answers in 200ms", marks: [{ kind: "number", value: "200" }] } as DraftLine)).toHaveLength(1);
  });

  it("shows the mark on a support level the way it is written", async () => {
    const { bullets } = await draftOf({ bullets: [{ text: "Gave Tier 3 support.", from: [] }] });
    expect(bullets.map(values)).toEqual([["Tier 3"]]);
    expect(openMarks({ text: bullets[0].text, marks: bullets[0].marks } as DraftLine)).toHaveLength(1);
  });

  it("cleans up what the AI wrote", async () => {
    const { bullets, notes } = await draftOf({
      bullets: [{ text: "- Kept\n records. [removed]", from: [1, 1, 9, "2"] }, { text: "kept records.", from: [] }, { text: " " }],
      notes: ["night shifts.", "Busy"],
    });
    expect(bullets).toEqual([{ text: "Kept records.", from: [1], marks: [] }]);
    expect(notes.map((n) => n.text)).toEqual(["Busy"]);
  });
});

describe("the draft next to the entry", () => {
  const plain = (text: string, from: number[] = []) => ({ text, from, marks: [] });
  const written: WrittenDraft = {
    bullets: [plain("Answered 40 calls a day.", [2]), plain("Kept patient records for two wards.", [1]), plain("Trained new clerks.")],
    tools: [{ text: "Epic", marks: [] }, { text: "SAP", marks: [] }],
    notes: [{ text: "The ward was new.", marks: [] }],
  };
  const setup = (change: (l: DraftLine) => DraftLine = (l) => l) => {
    const r = resume();
    const draft = makeDraft(r, "experience", 0, written)!;
    return { r, made: interview(r, { draft: { ...draft, lines: draft.lines.map(change) } }) };
  };

  it("keeps a bullet the AI left out, unless the user removes it", () => {
    const { r, made } = setup();
    expect(made.draft!.lines.filter((l) => l.kind === "bullet").map((l) => [l.old, l.text, l.on])).toEqual([
      [["Answered 40 calls a day."], "Answered 40 calls a day.", true],
      [["Ordered supplies."], "", false],
      [["Helped with patient records."], "Kept patient records for two wards.", true],
      [[], "Trained new clerks.", true],
    ]);
    expect(applyDraft(r, made)!.experience[0].bullets).toContain("Ordered supplies.");
    const removed = setup((l) => (l.old[0] === "Ordered supplies." ? { ...l, on: true } : l));
    expect(applyDraft(r, removed.made)!.experience[0].bullets).not.toContain("Ordered supplies.");
  });

  it("changes only this entry, and the skills only when ticked", () => {
    const { r, made } = setup((l) => (l.text === "Epic" ? { ...l, skill: true } : l));
    const before = JSON.stringify(r);
    const next = applyDraft(r, made)!;
    const bullets = ["Answered 40 calls a day.", "Ordered supplies.", "Kept patient records for two wards.", "Trained new clerks."];
    expect(next).toEqual({
      ...r,
      skills: ["Excel", "Epic"],
      experience: [
        { ...r.experience[0], bullets, description: bullets.join("\n"), technologies: ["Excel", "Epic", "SAP"], context_notes: "Night shifts.\nThe ward was new." },
        r.experience[1],
      ],
    });
    expect(JSON.stringify(r)).toBe(before);
  });

  it("says what happens to each bullet", () => {
    const { lines } = setup().made.draft!;
    expect(lines.filter((l) => l.kind === "bullet").map(bulletChange)).toEqual(["same", "left-out", "changed", "new"]);
    expect(bulletSummary(lines)).toBe("1 changed, 1 new");
    expect(bulletSummary(lines.map((l) => ({ ...l, on: l.written === "" })))).toBe("1 removed");
    expect(bulletSummary(lines.map((l) => ({ ...l, on: false })))).toBe("none changed");
  });

  it("adds all kept tools to the skills with one tick, also one that was left out and brought back", () => {
    const { r, made } = setup();
    const turn = (lines: DraftLine[], text: string, on: boolean) => lines.map((l) => (l.text === text ? { ...l, on } : l));
    const apply = (lines: DraftLine[]) => applyDraft(r, { ...made, draft: { ...made.draft!, lines } })!;
    const { lines } = made.draft!;
    expect(toolsForSkills(r, lines).map((l) => l.text)).toEqual(["Epic", "SAP"]);
    expect(toolsForSkills({ ...r, skills: ["epic"] }, lines).map((l) => l.text)).toEqual(["SAP"]);

    const without = withSkills(turn(lines, "SAP", false), true);
    expect(apply(without).skills).toEqual(["Excel", "Epic"]);
    expect(apply(without).experience[0].technologies).toEqual(["Excel", "Epic"]);
    expect(apply(turn(without, "SAP", true)).skills).toEqual(["Excel", "Epic", "SAP"]);
    expect(apply(withSkills(without, false)).skills).toEqual(["Excel"]);
  });

  it("uses edited text, and drops what the user doesn't want", () => {
    const { r, made } = setup((l) =>
      l.text.startsWith("Trained") ? { ...l, text: " Trained two\nclerks. " } : l.old.length > 0 || l.kind === "tool" ? { ...l, on: l.text.startsWith("Answered") } : { ...l, text: "" }
    );
    const [entry] = applyDraft(r, made)!.experience;
    expect(entry.bullets).toEqual(["Answered 40 calls a day.", "Ordered supplies.", "Helped with patient records.", "Trained two clerks."]);
    expect(entry.technologies).toEqual(["Excel"]);
    expect(entry.context_notes).toBe("Night shifts.");
  });

  it("merges bullets, and gives both back when that is dropped", () => {
    const r = resume();
    const draft = makeDraft(r, "experience", 0, { bullets: [plain("Kept records and answered 40 calls a day.", [1, 2]), plain("Ordered supplies.")], tools: [], notes: [] })!;
    expect(draft.lines.map(changesEntry)).toEqual([true, false]);
    expect(applyDraft(r, interview(r, { draft }))!.experience[0].bullets).toEqual(["Kept records and answered 40 calls a day.", "Ordered supplies."]);
    const off = { ...draft, lines: draft.lines.map((l, i) => (i === 0 ? { ...l, on: false } : l)) };
    expect(applyDraft(r, interview(r, { draft: off }))).toEqual(r);
  });

  it("goes by the text when the AI repeats a bullet with the wrong number", () => {
    const r = resume();
    const draft = makeDraft(r, "experience", 0, { bullets: [plain("Helped with patient records.", [2]), plain("Answered 40 calls a day.", [1]), plain("Ordered supplies.", [3])], tools: [], notes: [] })!;
    expect(draft.lines.some(changesEntry)).toBe(false);
    expect(draft.lines).toHaveLength(3);
  });

  it("tells the AI which bullets the user removed", () => {
    const { r, made } = setup((l) => (l.old[0] === "Ordered supplies." ? { ...l, on: true } : l));
    expect(buildRequest(r, 0, made, "draft")!.previous).toContainEqual({ text: "Ordered supplies.", wanted: false });
  });

  it("keeps a contact detail the AI didn't see", () => {
    const r = resume({ experience: [job({ bullets: ["Ran helpdesk@ward.org alone."] })] });
    const [line] = makeDraft(r, "experience", 0, { bullets: [plain("Ran [removed] alone.", [1])], tools: [], notes: [] })!.lines;
    expect(line.text).toBe("Ran helpdesk@ward.org alone.");
  });

  it("works for a project too", () => {
    const r = resume();
    const draft = makeDraft(r, "project", 0, { bullets: [plain("Built a rota sheet for 12 nurses.", [1])], tools: [{ text: "Excel", marks: [] }], notes: [] })!;
    const next = applyDraft(r, interview(r, { draft }, "project"))!;
    expect(next.projects[0]).toMatchObject({ name: "Rota", bullets: ["Built a rota sheet for 12 nurses."], technologies: ["Excel"], done_at: project.done_at });
    expect(next.experience).toBe(r.experience);
    expect(buildRequest(r, 0, interview(r, {}, "project"), "ask")!.entry.about).toBe("Rota, Maker. 2022. Done at City Hospital, Ward clerk");
  });
});

describe("never on another entry", () => {
  const draftFor = (r: Resume) => interview(r, { draft: makeDraft(r, "experience", 0, { bullets: [{ text: "New.", from: [], marks: [] }], tools: [], notes: [] }) });

  it("finds the entry again after moving or renaming it", () => {
    const r = resume();
    const { entry } = interview(r);
    expect(findEntry({ ...r, experience: [r.experience[1], r.experience[0]] }, entry)).toBe(1);
    expect(findEntry({ ...r, experience: [r.experience[1], { ...r.experience[0], company: "Leeds Hospital" }] }, entry)).toBe(1);
  });

  it("gives up when the entry is gone, or two look the same", () => {
    const r = resume();
    const made = draftFor(r);
    expect(applyDraft({ ...r, experience: [r.experience[1]] }, made)).toBeNull();
    expect(applyDraft({ ...r, experience: [r.experience[0], r.experience[0]] }, made)).toBeNull();
    expect(applyDraft({ ...r, experience: [r.experience[0], { ...r.experience[0], bullets: ["Other"] }] }, made)?.experience[0].bullets).toContain("New.");
    const empty = resume({ experience: [job({ bullets: [], description: null, technologies: [], context_notes: "" })] });
    expect(findEntry({ ...empty, experience: [{ ...empty.experience[0], company: "Elsewhere" }] }, interview(empty).entry)).toBe(-1);
  });

  it("refuses a draft for text that has changed since", () => {
    const r = resume();
    const made = draftFor(r);
    expect(isCurrent(r, 0, made)).toBe(true);
    const edited = { ...r, experience: [job({ bullets: ["Typed by hand."] }), r.experience[1]] };
    expect(isCurrent(edited, 0, made)).toBe(false);
    expect(applyDraft(edited, made)).toBeNull();
    expect(entryBullets(edited.experience[0])).toEqual(["Typed by hand."]);
  });
});

describe("a new entry", () => {
  const adding = (kind: EntryKind, form: Partial<NewEntryForm>, more: Partial<ResumeInterview> = {}): ResumeInterview => ({
    ...newEntryInterview("n", kind),
    form: { ...EMPTY_FORM, ...form },
    started: true,
    ...more,
  });
  const cook = { job_title: " Cook ", company: "Blue Inn", start_date: "2020", end_date: "2021" };
  const written: WrittenDraft = {
    bullets: [{ text: "Cooked for 80 guests.", from: [], marks: [] }, { text: "Ran the grill.", from: [], marks: [] }],
    tools: [{ text: "Rational oven", marks: [] }],
    notes: [{ text: "A seasonal job.", marks: [] }],
  };
  const drafted = (r: Resume, i: ResumeInterview, change: (l: DraftLine) => DraftLine = (l) => l): ResumeInterview => {
    const { resume: shown, index } = placeOf(r, i);
    const draft = makeDraft(shown, i.entry.kind, index, written)!;
    return { ...i, draft: { ...draft, lines: draft.lines.map(change) } };
  };
  const requestFor = (r: Resume, i: ResumeInterview, wanted: "ask" | "draft" = "ask") => {
    const { resume: shown, index } = placeOf(r, i);
    return buildRequest(shown, index, i, wanted)!;
  };

  it("adds a job from the form and the accepted lines, and changes nothing else", () => {
    const r = resume();
    const before = JSON.stringify(r);
    const made = drafted(r, adding("experience", cook), (l) => (l.kind === "tool" ? { ...l, skill: true } : { ...l, on: l.text !== "Ran the grill." }));
    expect(made.draft!.lines.every((l) => l.old.length === 0)).toBe(true);
    expect(applyDraft(r, made)).toEqual({
      ...r,
      skills: ["Excel", "Rational oven"],
      experience: [
        ...r.experience,
        {
          job_title: "Cook",
          company: "Blue Inn",
          location: "",
          start_date: "2020",
          end_date: "2021",
          technologies: ["Rational oven"],
          bullets: ["Cooked for 80 guests."],
          description: "Cooked for 80 guests.",
          context_notes: "A seasonal job.",
        },
      ],
    });
    expect(JSON.stringify(r)).toBe(before);
  });

  it("adds a project that keeps its job, also when the user said there is none", () => {
    const r = resume();
    const done_at = { company: "Old Mill", job_title: "Porter" };
    const add = (form: Partial<NewEntryForm>) => applyDraft(r, drafted(r, adding("project", { name: "Trolley plan", date: "2020", ...form })))!;
    expect(add({ done_at }).projects).toEqual([project, expect.objectContaining({ name: "Trolley plan", date: "2020", done_at, technologies: ["Rational oven"] })]);
    expect(add({ done_at }).experience).toBe(r.experience);
    expect(add({ done_at: null }).projects[1].done_at).toBeNull();
    // Not picked: worked out from the resume, as for a project added by hand.
    expect(add({}).projects[1]).not.toHaveProperty("done_at");
  });

  it("is never taken for an entry with the same name", () => {
    const r = resume();
    const { job_title, company, start_date } = job();
    const next = applyDraft(r, drafted(r, adding("experience", { job_title, company, start_date: start_date! })))!;
    expect(next.experience.slice(0, 2)).toEqual(r.experience);
    expect(next.experience).toHaveLength(3);
  });

  it("works on a resume without any entries", () => {
    const r = resume({ experience: undefined, projects: undefined });
    expect(applyDraft(r, drafted(r, adding("experience", cook)))!.experience).toHaveLength(1);
    expect(applyDraft(r, drafted(r, adding("project", { name: "Rota" })))!.projects).toHaveLength(1);
  });

  it("adds nothing without a draft", () => {
    expect(applyDraft(resume(), adding("experience", cook))).toBeNull();
  });

  it("asks from the form, and says that nothing is written yet", async () => {
    const sent = requestFor(resume(), adding("project", { name: "Trolley plan", date: "2020", done_at: { company: "Old Mill", job_title: "Porter" } }));
    expect(sent.entry).toMatchObject({ isNew: true, about: "Trolley plan. 2020. Done at Old Mill, Porter", bullets: [], technologies: [], notes: "" });
    expect(readRequest(JSON.parse(JSON.stringify(sent)))).toEqual(sent);
    const { llm, prompts } = ai(asks("What was it for?"));
    await nextStep(sent, llm);
    expect(prompts[0]).toContain("add a new project");
    expect(prompts[0]).toContain("Nothing is written down yet");
  });

  it("marks what the user never gave", async () => {
    const input = requestFor(resume(), adding("experience", cook, { turns: [turn("How many guests?", "About 80")] }), "draft");
    const reply = await nextStep(input, ai(writes({ bullets: [{ text: "Cooked for 80 guests with 5 people.", from: [] }] })).llm);
    expect(reply).toMatchObject({ draft: { bullets: [{ marks: [{ kind: "number", value: "5" }] }] } });
  });

  it("doesn't let the AI write one from nothing", async () => {
    const draft = (more: Partial<ResumeInterview>) => nextStep(requestFor(resume(), adding("experience", cook, more), "draft"), ai(writes({ notes: ["Busy"] })).llm);
    for (const more of [{}, { turns: [turn("What did you do?", "")] }]) await expect(draft(more)).rejects.toThrow(NOTHING_TO_WRITE);
    for (const more of [{ goal: "The grill" }, { material: "Ran the grill" }, { turns: [turn("What did you do?", "Cooked")] }]) expect(await draft(more)).toHaveProperty("draft");
    expect(failureMessage(new Error(NOTHING_TO_WRITE))).toBe(NOTHING_TO_WRITE);
  });

  it("doesn't take a draft the AI writes by itself after only skipped questions", async () => {
    const skipped = requestFor(resume(), adding("experience", cook, { turns: [turn("What did you do?", "")] }));
    const { llm, prompts } = ai(writes({ bullets: [{ text: "Cooked meals.", from: [] }] }));
    await expect(nextStep(skipped, llm)).rejects.toThrow(NOTHING_TO_WRITE);
    expect(prompts[0]).toContain("Don't write a draft yet");
    expect(await nextStep(skipped, ai(asks("Which meals?")).llm)).toHaveProperty("question");
  });

  it("keeps the form and the answers in the browser", () => {
    const r = resume();
    const open = adding("experience", cook, { turns: [turn("A?", "b"), { question: q("C?"), answer: null }], answer: { choices: [], text: "half" } });
    const all = [open, drafted(r, open), adding("project", { name: "Rota", done_at: null }), adding("project", { name: "Rota", done_at: { company: "B", job_title: "" } }), adding("project", { name: "Rota" })];
    expect(readInterviews(JSON.stringify(all))).toEqual(all);
    // From before new entries could be added.
    expect(readInterviews(JSON.stringify([{ ...interview(r), form: undefined }]))[0].form).toBeNull();
  });

  it("is worth keeping once anything is filled in", () => {
    const fresh = newEntryInterview("n", "project");
    expect(isWorthKeeping(fresh)).toBe(false);
    expect(isWorthKeeping({ ...fresh, form: { ...EMPTY_FORM, date: "2020" } })).toBe(true);
    expect(entryFromForm("project", EMPTY_FORM)).toMatchObject({ name: "", bullets: [] });
  });
});

describe("kept in the browser", () => {
  it("reads back everything, half an answer included", () => {
    const r = resume();
    const open: ResumeInterview = interview(r, { goal: "g", material: "m", turns: [turn("A?", "b"), { question: q("C?", ["D", "E"]), answer: null }], answer: { choices: ["D"], text: "and" } });
    const drafted = { ...open, id: "b", correction: "Shorter", corrections: ["x"], draft: makeDraft(r, "experience", 0, { bullets: [{ text: "Kept 9.", from: [1], marks: [{ kind: "number", value: "9" }] }], tools: [], notes: [] }) };
    expect(readInterviews(JSON.stringify([open, drafted]))).toEqual([open, drafted]);
    expect([open, drafted].map(stageOf)).toEqual(["question", "draft"]);
    expect(stageOf(withAnswer(open))).toBe("waiting");
    expect(withAnswer(open).turns[1].answer).toEqual({ choices: ["D"], text: "and", skipped: false });
    expect(withAnswer(open, true).turns[1].answer).toEqual({ choices: [], text: "", skipped: true });
  });

  it("leaves out what it can't read", () => {
    for (const saved of [null, "", "{", "7", '[1, {"id":"x"}, {"id":"x","entry":{"kind":"other","key":""}}]']) expect(readInterviews(saved)).toEqual([]);
    expect(isWorthKeeping(newInterview("a", interview(resume()).entry))).toBe(false);
  });
});

describe("when the AI fails", () => {
  it("says what to do in plain words", () => {
    expect(failureMessage(new Error("LLM API key not configured. Please configure your AI provider"))).toBe("Add an AI key in Settings first.");
    expect(failureMessage(new Error("LLM provider not configured."))).toBe("Add an AI key in Settings first.");
    expect(failureMessage(Object.assign(new Error("OpenAI API error (401): no"), { status: 401 }))).toContain("didn't accept your key");
    expect(failureMessage(Object.assign(new Error("quota per day"), { status: 429 }))).toContain("limit for today");
    expect(failureMessage(Object.assign(new Error("slow down"), { status: 429 }))).toContain("limit for now");
    expect(failureMessage(new Error("The AI's answer couldn't be read."))).toContain("Try again in a moment");
  });
});
