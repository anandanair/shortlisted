import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Job } from "@/types";

type RowProps = { job: Job; onPass: () => void; onAdd: () => void };
const { success, error, rows } = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), rows: new Map<string, RowProps>() }));
vi.mock("sonner", () => ({ toast: { success, error } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/jobs/maybe",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/providers/RealtimeJobsProvider", () => ({ useRealtimeJobs: () => ({ markJobMutated: vi.fn() }) }));
vi.mock("@/components/jobs/pass/PassReasonDialog", () => ({ useTellUsWhy: () => () => undefined }));
vi.mock("./useResumeStages", () => ({ useResumeStages: () => new Map() }));
vi.mock("../SearchComponent", () => ({ default: () => null }));
vi.mock("../FilterButton", () => ({ default: () => null }));
vi.mock("../RefreshButton", () => ({ default: () => null }));
vi.mock("../JobImportModal", () => ({ JobImportModal: () => null }));
vi.mock("../details/JobDetailView", () => ({ default: () => null }));
vi.mock("@/components/phone/FindJobsButton", () => ({ default: () => null }));
vi.mock("@/components/queue/ReportButton", () => ({ default: () => null }));
vi.mock("@/components/phone/jobs/JobsPhoneHeader", () => ({ default: () => null }));
vi.mock("@/components/ui/app-select", () => ({ AppSelect: () => null }));
vi.mock("./JobRow", () => ({
  default: (props: RowProps) => {
    rows.set(props.job.job_id, props);
    return null;
  },
}));

import JobsBoard from "./JobsBoard";

const maybeJob = { job_id: "a", job_state: "maybe", status: "new", is_interested: null } as unknown as Job;

describe("Not for me right after Add to Matches", () => {
  const order: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    order.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const isMove = url.endsWith("/move");
      // A slow answer to the move, longer than the job stays in place.
      if (isMove) await new Promise((resolve) => setTimeout(resolve, 900));
      order.push(isMove ? "moved" : `interest ${JSON.parse(init.body as string).is_interested}`);
      return { ok: true, json: async () => ({ job_state: "new" }) };
    });
    renderToString(
      createElement(JobsBoard, {
        tab: "maybe",
        initialJobs: [maybeJob],
        total: 1,
        tabCounts: { matchesCount: 0, interestedCount: 0, maybeCount: 1 } as never,
        sort: "total",
      }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is saved after the move, once, and can be undone", async () => {
    rows.get("a")!.onAdd();
    await vi.advanceTimersByTimeAsync(200);
    rows.get("a")!.onPass();
    await vi.advanceTimersByTimeAsync(550);
    rows.get("a")!.onPass();
    await vi.advanceTimersByTimeAsync(1000);

    expect(order).toEqual(["moved", "interest false"]);
    expect(success.mock.calls.map(([title]) => title)).toEqual(["Added to Matches", "Hidden from your list"]);

    success.mock.calls[1][1].action.onClick();
    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(["moved", "interest false", "interest null"]);
    expect(error).not.toHaveBeenCalled();
  });
});
