import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { callTulumApi } from "@/lib/nestjs-client";

// Every venue's upcoming events, also those the venue capacity filter keeps
// out of the public feed: Outreach needs them. Admins only (403 otherwise).
export async function GET(request: NextRequest) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return callTulumApi(request, "/venue-capacity/upcoming-events", {
    forwardSearchParams: true,
  });
}
