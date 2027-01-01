import { revalidatePath, revalidateTag } from "next/cache";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocalDataError, restoreLocalDatabase } from "@/lib/db/local/backup";
import { POST } from "./route";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}));
vi.mock("@/lib/demo/guard", () => ({ demoGuard: async () => null }));
vi.mock("@/lib/db/local/backup", async (original) => ({
  ...(await original<typeof import("@/lib/db/local/backup")>()),
  restoreLocalDatabase: vi.fn(),
}));

const post = () =>
  POST(
    new NextRequest("http://localhost:3000/api/data/restore", {
      method: "POST",
      body: "a backup",
      headers: { host: "localhost:3000", origin: "http://localhost:3000" },
    })
  );

describe("POST /api/data/restore", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("clears cached numbers once the backup is in place", async () => {
    vi.mocked(restoreLocalDatabase).mockImplementation(async () => {
      expect(revalidateTag).not.toHaveBeenCalled();
    });
    expect((await post()).status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledWith("dashboard-stats", "default");
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("reports a failed restore and leaves the cache alone", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(restoreLocalDatabase).mockRejectedValue(new LocalDataError("Not a backup.", 400));
    const res = await post();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Not a backup." });
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
