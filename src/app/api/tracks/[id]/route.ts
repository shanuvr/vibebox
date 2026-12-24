import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { mutateState, toApiSnapshot } from "@/lib/stateService";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const { id: trackId } = await context.params;
    if (!trackId) {
      return NextResponse.json({ error: "Missing track ID." }, { status: 400 });
    }

    const outcome = await mutateState<
      { ok: true } | { error: string; status: number }
    >((draft) => {
      const idx = draft.queue.findIndex((t) => t.trackId === trackId);
      if (idx === -1) {
        return {
          changed: false,
          result: { error: "Track is no longer in the queue.", status: 404 },
        };
      }

      const target = draft.queue[idx];
      if (target.userId !== auth.session.userId && !auth.session.isAdmin) {
        return {
          changed: false,
          result: { error: "You can only delete your own songs.", status: 403 },
        };
      }

      const nextQueue = [
        ...draft.queue.slice(0, idx),
        ...draft.queue.slice(idx + 1),
      ];
      return {
        changed: true,
        result: { ok: true },
        next: { queue: nextQueue },
      };
    });

    if ("error" in outcome.result) {
      return NextResponse.json(
        { error: outcome.result.error },
        { status: outcome.result.status }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        version: outcome.state.version,
        state: toApiSnapshot(outcome.state, auth.session.userId),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to remove track.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

