import { NextResponse } from "next/server";
import { getLocalAppVersion } from "@/lib/system/releases";

export const dynamic = "force-dynamic";

export async function GET() {
  const { version, buildVersion, testBuild } = getLocalAppVersion();
  return NextResponse.json({
    ok: true,
    version,
    buildVersion,
    testBuild,
    pid: process.pid,
    runtime: process.env.VERCEL === "1" ? "vercel" : "local",
    uptimeSeconds: Math.round(process.uptime()),
  });
}
