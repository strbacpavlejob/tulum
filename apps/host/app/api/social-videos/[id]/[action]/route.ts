import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { callTulumApi } from "@/lib/nestjs-client";

// An admin's step on a video: approve its reel, confirm the TikTok post made
// by hand, give a platform up or try it again. The query (platform,
// permalink) goes along. Admins only (403 otherwise).
const ACTIONS = new Set(["approve", "confirm", "abandon", "retry"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; action: string }> },
) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id, action } = await params;
  if (!UUID.test(id) || !ACTIONS.has(action))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  return callTulumApi(request, `/social-videos/${id}/${action}`, {
    forwardSearchParams: true,
  });
}
