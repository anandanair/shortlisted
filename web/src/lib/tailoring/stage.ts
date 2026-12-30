/**
 * The resume of a job that was just marked as interested: it starts in a moment, is being written,
 * is written but couldn't be checked yet, didn't work, or has to wait because today's resumes are used up.
 */
export type ResumeStage = "soon" | "writing" | "unchecked" | "failed" | "limit";

export const isBeingWritten = (stage: ResumeStage | null): boolean => stage === "soon" || stage === "writing";
