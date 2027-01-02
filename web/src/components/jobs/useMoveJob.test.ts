import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Job } from "@/types";

const { success, error, moveJob } = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), moveJob: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success, error } }));
vi.mock("@/components/providers/RealtimeJobsProvider", () => ({ useRealtimeJobs: () => ({ markJobMutated: vi.fn() }) }));
vi.mock("@/lib/jobs-list-memory", () => ({ updateRememberedJob: vi.fn() }));
vi.mock("@/lib/jobs/maybe", () => ({ moveJob }));

import { afterMove, useMoveJob } from "./useMoveJob";

const job = (id: string) => ({ job_id: id, job_state: "maybe" }) as unknown as Job;

/** Renders the hook once and hands back what it returns. */
function renderMove(onMoved: (job: Job) => void) {
  let result: ReturnType<typeof useMoveJob> | undefined;
  function Probe() {
    result = useMoveJob(onMoved);
    return null;
  }
  renderToString(createElement(Probe));
  return result!.move;
}

describe("useMoveJob", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    moveJob.mockImplementation(async () => ({ job_state: "new" }));
  });

  it("moves a job once and says so once on a double click", async () => {
    const onMoved = vi.fn();
    const move = renderMove(onMoved);
    await Promise.all([move(job("a"), "list"), move(job("a"), "list")]);

    expect(moveJob).toHaveBeenCalledTimes(1);
    expect(onMoved).toHaveBeenCalledTimes(1);
    expect(success).toHaveBeenCalledTimes(1);
  });

  it("keeps the job in place until a double click is over, also when the answer is quick", async () => {
    vi.useFakeTimers();
    try {
      const onMoved = vi.fn();
      const move = renderMove(onMoved);
      const first = move(job("a"), "list");
      await vi.advanceTimersByTimeAsync(400);
      expect(onMoved).not.toHaveBeenCalled();
      await move(job("a"), "list");
      await vi.advanceTimersByTimeAsync(200);
      await first;

      expect(moveJob).toHaveBeenCalledTimes(1);
      expect(onMoved).toHaveBeenCalledTimes(1);
      expect(success).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("moves two different jobs at the same time", async () => {
    const move = renderMove(vi.fn());
    await Promise.all([move(job("a"), "list"), move(job("b"), "list")]);

    expect(moveJob).toHaveBeenCalledTimes(2);
    expect(success).toHaveBeenCalledTimes(2);
  });

  it("can move the same job again after Undo", async () => {
    const move = renderMove(vi.fn());
    await move(job("a"), "list");
    success.mock.calls[0][1].action.onClick();
    await vi.waitFor(() => expect(moveJob).toHaveBeenCalledTimes(2));
    expect(moveJob.mock.calls[1].slice(0, 2)).toEqual(["a", "maybe"]);

    await move(job("a"), "list");
    expect(moveJob).toHaveBeenCalledTimes(3);
    expect(success).toHaveBeenCalledTimes(2);
  });

  it("can try again after the move failed", async () => {
    const move = renderMove(vi.fn());
    moveJob.mockRejectedValueOnce(new Error("Offline"));
    await move(job("a"), "list");
    expect(error).toHaveBeenCalledWith("Offline");

    await move(job("a"), "list");
    expect(success).toHaveBeenCalledTimes(1);
  });

  it("lets the next action on the job wait until it has arrived on its new list", async () => {
    const order: string[] = [];
    const move = renderMove(() => order.push("arrived"));
    const moving = move(job("a"), "list");
    const next = afterMove(job("a")).then((now) => {
      order.push("next");
      return now;
    });
    await moving;

    expect(await next).toMatchObject({ job_id: "a", job_state: "new" });
    expect(order).toEqual(["arrived", "next"]);
  });

  it("lets only one action wait for the same job", async () => {
    const move = renderMove(vi.fn());
    const moving = move(job("a"), "list");
    const [first, second] = await Promise.all([afterMove(job("a")), afterMove(job("a"))]);
    await moving;

    expect(first).toMatchObject({ job_state: "new" });
    expect(second).toBeNull();
  });

  it("goes on with the job as it was when the move failed, or when there was none", async () => {
    const move = renderMove(vi.fn());
    moveJob.mockRejectedValueOnce(new Error("Offline"));
    const moving = move(job("a"), "list");
    expect(await afterMove(job("a"))).toEqual(job("a"));
    await moving;

    expect(await afterMove(job("b"))).toEqual(job("b"));
  });
});
