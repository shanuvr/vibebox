import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  bumpDailyStat,
  isHostOnline,
  mutateState,
  pickNextTrackFromState,
  toApiSnapshot,
} from "@/lib/stateService";
import { MAX_QUEUE_TOTAL, MAX_SONGS_PER_USER } from "@/lib/team";
import type { QueuedTrack } from "@/lib/types";
import { extractYouTubeId, fetchYouTubeMetadata } from "@/lib/youtube";

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json().catch(() => null)) as {
      url?: unknown;
    } | null;

    const rawUrl = typeof body?.url === "string" ? body.url : "";
    const videoId = extractYouTubeId(rawUrl);

    if (!videoId) {
      return NextResponse.json(
        {
          error:
            "That doesn't look like a valid YouTube link. Try youtube.com/watch?v=... or youtu.be/...",
        },
        { status: 400 }
      );
    }

    const userId = auth.session.userId;
    const metadata = await fetchYouTubeMetadata(videoId);

    const outcome = await mutateState<
      | { error: string; status: number }
      | { track: QueuedTrack; autoStarted: boolean; status: number }
    >((draft, now) => {
      if (draft.nowPlaying?.videoId === videoId) {
        return {
          changed: false,
          result: { error: "That song is already playing right now!", status: 409 },
        };
      }

      if (draft.queue.some((t) => t.videoId === videoId)) {
        return {
          changed: false,
          result: { error: "That song is already waiting in the queue!", status: 409 },
        };
      }

      if (draft.queue.length >= MAX_QUEUE_TOTAL) {
        return {
          changed: false,
          result: {
            error: `Queue is full (${MAX_QUEUE_TOTAL} songs max). Try again in a bit.`,
            status: 409,
          },
        };
      }

      const userQueuedCount = draft.queue.filter((t) => t.userId === userId).length;
      if (userQueuedCount >= MAX_SONGS_PER_USER) {
        return {
          changed: false,
          result: {
            error: `You already have ${MAX_SONGS_PER_USER} songs queued. Wait for one to play!`,
            status: 409,
          },
        };
      }

      const newTrack: QueuedTrack = {
        trackId: randomUUID(),
        videoId,
        title: metadata.title,
        author: metadata.author,
        thumbnail: metadata.thumbnail,
        userId,
        createdAt: now,
      };

      draft.queue.push(newTrack);

      let autoStarted = false;
      let nextNowPlaying = draft.nowPlaying;
      let nextQueue = draft.queue;
      let nextLastPlayedAt = draft.lastPlayedAt;
      let nextPriorityTrackId = draft.priorityTrackId ?? null;

      if (
        (!draft.nowPlaying || draft.nowPlaying.isFallback) &&
        isHostOnline(draft.hostSeenAt, now)
      ) {
        const picked = pickNextTrackFromState(draft, now, {
          preserveVolumeFrom: draft.nowPlaying,
        });
        nextNowPlaying = picked.nowPlaying;
        nextQueue = picked.queue;
        nextLastPlayedAt = picked.lastPlayedAt;
        nextPriorityTrackId = picked.priorityTrackId;
        autoStarted = nextNowPlaying !== null;
      }

      const nextDailyStats = bumpDailyStat(
        draft.dailyStats,
        userId,
        "queued",
        now
      );

      return {
        changed: true,
        result: { track: newTrack, autoStarted, status: 201 },
        next: {
          nowPlaying: nextNowPlaying,
          queue: nextQueue,
          lastPlayedAt: nextLastPlayedAt,
          priorityTrackId: nextPriorityTrackId,
          dailyStats: nextDailyStats,
          userSeenAt: { ...draft.userSeenAt, [userId]: now },
        },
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
        track: outcome.result.track,
        autoStarted: outcome.result.autoStarted,
        version: outcome.state.version,
        state: toApiSnapshot(outcome.state, userId),
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to add YouTube track.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
