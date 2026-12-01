import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { callTulumApi } from "@/lib/nestjs-client";

// The latest TikTok video made on the dashboard: rendering in the
// background, or what came of it. Admins only (403 otherwise).
export async function GET(request: NextRequest) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return callTulumApi(request, "/social-videos/tiktok");
}

// Starts making a TikTok video, any day and from any theme. The API answers
// at once and renders in the background; once done it is listed with the
// videos, to download, post in the TikTok app and confirm. Admins only.
export async function POST(request: NextRequest) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const params = new URLSearchParams();
  const theme = request.nextUrl.searchParams.get("theme");
  if (theme) params.set("theme", theme);
  const query = params.toString();
  return callTulumApi(
    request,
    `/social-videos/tiktok${query ? `?${query}` : ""}`,
  );
}
