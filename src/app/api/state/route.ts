import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  isHostOnline,
  toApiSnapshot,
  touchHeartbeat,
} from "@/lib/stateService";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const searchParams = req.nextUrl.searchParams;
    const isHostPoll =
      searchParams.get("host") === "1" && auth.session.isAdmin;
    const sinceParam = searchParams.get("since");
    const sinceVersion =
      sinceParam !== null && /^\d+$/.test(sinceParam)
        ? Number(sinceParam)
        : null;

    const now = Date.now();
    const state = await touchHeartbeat(auth.session.userId, {
      isHost: isHostPoll,
      now,
    });

    const headers = { "Cache-Control": "no-store" };

    if (sinceVersion !== null && sinceVersion === state.version) {
      return NextResponse.json(
        {
          unchanged: true,
          version: state.version,
          hostOnline: isHostOnline(state.hostSeenAt, now),
          serverTime: now,
        },
        { headers }
      );
    }

    return NextResponse.json(toApiSnapshot(state, auth.session.userId, now), {
      headers,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load soundbar state.";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
