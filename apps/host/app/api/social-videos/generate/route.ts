import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { callTulumApi } from "@/lib/nestjs-client";

// Renders a video now to look at. Always a dry run: from the dashboard a
// video is never recorded or published this way. A render takes a few
// minutes; if this request is cut off first, the API still finishes it.
// Admins only (403 otherwise).
export async function POST(request: NextRequest) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const params = new URLSearchParams({ dryRun: "true" });
  const theme = request.nextUrl.searchParams.get("theme");
  if (theme) params.set("theme", theme);
  return callTulumApi(request, `/social-videos/generate?${params}`);
}
