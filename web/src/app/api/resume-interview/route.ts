import { NextResponse } from "next/server";
import { callLLM } from "@/lib/llm/gateway";
import { readBody } from "@/lib/plan/route-error";
import { nextStep, readRequest } from "@/lib/resume-interview/ask";
import { failureMessage } from "@/lib/resume-interview/failure";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * One step of the interview about an experience or project: an `InterviewRequest` in, the next
 * question or a draft out. Nothing is stored: the interview is kept in the browser.
 */
export async function POST(req: Request) {
  const input = readRequest(await readBody(req));
  if (!input) return NextResponse.json({ error: "Give this entry a name first." }, { status: 400 });
  try {
    return NextResponse.json(await nextStep(input, (options) => callLLM(options, 2)));
  } catch (err) {
    console.warn("[Resume interview] No answer from the AI:", (err as Error)?.message);
    return NextResponse.json({ error: failureMessage(err) }, { status: 502 });
  }
}
