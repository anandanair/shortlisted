import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Job } from "@/types";

type RowProps = { job: Job; onPass: () => void };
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

const job = (id: string) => ({ job_id: id, job_state: "maybe", status: "new", is_interested: null }) as unknown as Job;
const patch = vi.fn(async (_url: string, init: RequestInit) => ({ ok: true, json: async () => JSON.parse(init.body as string) }));
const sent = () => patch.mock.calls.map(([url, init]) => [url, JSON.parse(init.body as string).is_interested]);

describe("Not for me in the jobs list", () => {
  // One clock for all tests: the half second counts on from one to the next.
  beforeAll(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", patch);
  });
  beforeEach(() => {
    vi.clearAllMocks();
    // Past the half second of the test before.
    vi.advanceTimersByTime(60_000);
    renderToString(
      createElement(JobsBoard, {
        tab: "maybe",
        initialJobs: [job("a"), job("b")],
        total: 2,
        tabCounts: { matchesCount: 0, interestedCount: 0, maybeCount: 2 } as never,
        sort: "total",
      }),
    );
  });
  afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("hides one job on a double click, though the next one is under the pointer by then", async () => {
    rows.get("a")!.onPass();
    await vi.advanceTimersByTimeAsync(150);
    rows.get("b")!.onPass();
    await vi.advanceTimersByTimeAsync(1000);

    expect(sent()).toEqual([["/api/jobs/a", false]]);
    expect(success).toHaveBeenCalledTimes(1);
  });

  it("hides the next job on a click after that", async () => {
    rows.get("a")!.onPass();
    await vi.advanceTimersByTimeAsync(600);
    rows.get("b")!.onPass();
    await vi.advanceTimersByTimeAsync(0);

    expect(sent()).toEqual([["/api/jobs/a", false], ["/api/jobs/b", false]]);
  });

  it("still undoes the hidden job right after a double click", async () => {
    rows.get("a")!.onPass();
    rows.get("b")!.onPass();
    await vi.advanceTimersByTimeAsync(0);
    success.mock.calls[0][1].action.onClick();
    await vi.advanceTimersByTimeAsync(0);

    expect(sent()).toEqual([["/api/jobs/a", false], ["/api/jobs/a", null]]);
    expect(error).not.toHaveBeenCalled();
  });
});
