import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  computeEligibleVoters,
  evaluateSkipVoteToggle,
} from "@/lib/scheduler";
import {
  createToast,
  isHostOnline,
  mutateState,
  pickNextTrackFromState,
  toApiSnapshot,
} from "@/lib/stateService";
import { getDisplayName } from "@/lib/team";
import type { ActionPayload } from "@/lib/types";

const ADMIN_ONLY_ACTIONS = new Set([
  "started",
  "ended",
  "failed",
  "force_skip",
  "toggle_pause",
  "toggle_mute",
  "set_volume",
]);

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json().catch(() => null)) as ActionPayload | null;
    if (!body || typeof body.type !== "string") {
      return NextResponse.json(
        { error: "Invalid action payload." },
        { status: 400 }
      );
    }

    if (ADMIN_ONLY_ACTIONS.has(body.type) && !auth.session.isAdmin) {
      return NextResponse.json(
        { error: "Only the Admin soundbar account can perform this action." },
        { status: 403 }
      );
    }

    const outcome = await mutateState<
      { ok: boolean; ignored: boolean } | { error: string; status: number }
    >((draft, now) => {
      const current = draft.nowPlaying;

      switch (body.type) {
        case "started": {
          if (!current || current.trackId !== body.trackId) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          if (current.playerState === "playing" && current.startedAt !== null) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const durationSec =
            typeof body.durationSec === "number" &&
            Number.isFinite(body.durationSec) &&
            body.durationSec > 0
              ? Math.round(body.durationSec)
              : current.durationSec;

          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: {
                ...current,
                playerState: "playing",
                startedAt: current.startedAt ?? now,
                durationSec,
              },
            },
          };
        }

        case "ended":
        case "force_skip": {
          if (!current || current.trackId !== body.trackId) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const shouldPickNext = isHostOnline(draft.hostSeenAt, now);
          const picked = shouldPickNext
            ? pickNextTrackFromState(draft, now, { preserveVolumeFrom: current })
            : {
                nowPlaying: null,
                queue: draft.queue,
                lastPlayedAt: draft.lastPlayedAt,
              };

          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: picked.nowPlaying,
              queue: picked.queue,
              lastPlayedAt: picked.lastPlayedAt,
              lastToast:
                body.type === "force_skip"
                  ? createToast(`Skipped "${current.title}".`, "info", now)
                  : draft.lastToast,
            },
          };
        }

        case "failed": {
          if (!current || current.trackId !== body.trackId) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          // Refund turn: restore previousLastPlayedAt for the failed track's owner
          const refundedLastPlayedAt: Record<string, number> = {
            ...draft.lastPlayedAt,
            [current.userId]: current.previousLastPlayedAt ?? 0,
          };
          const refundedState = {
            ...draft,
            lastPlayedAt: refundedLastPlayedAt,
          };
          const shouldPickNext = isHostOnline(draft.hostSeenAt, now);
          const picked = shouldPickNext
            ? pickNextTrackFromState(refundedState, now, {
                preserveVolumeFrom: current,
              })
            : {
                nowPlaying: null,
                queue: draft.queue,
                lastPlayedAt: refundedLastPlayedAt,
              };

          const ownerName = getDisplayName(current.userId);
          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: picked.nowPlaying,
              queue: picked.queue,
              lastPlayedAt: picked.lastPlayedAt,
              lastToast: createToast(
                `YouTube blocked ${ownerName}'s video — skipped & turn refunded.`,
                "warning",
                now
              ),
            },
          };
        }

        case "toggle_pause": {
          if (!current || current.trackId !== body.trackId) {
            return { changed: false, result: { ok: true, ignored: true } };
          }

          if (current.playerState === "paused") {
            return {
              changed: true,
              result: { ok: true, ignored: false },
              next: {
                nowPlaying: {
                  ...current,
                  playerState: "playing",
                  startedAt: now,
                },
              },
            };
          }

          const additionalSec =
            current.startedAt !== null
              ? Math.max(0, (now - current.startedAt) / 1000)
              : 0;

          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: {
                ...current,
                playerState: "paused",
                elapsedBeforePauseSec:
                  (current.elapsedBeforePauseSec ?? 0) + additionalSec,
                startedAt: null,
              },
            },
          };
        }

        case "toggle_mute": {
          if (!current) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: { ...current, isMuted: !current.isMuted },
            },
          };
        }

        case "set_volume": {
          if (!current) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const vol = Math.max(
            0,
            Math.min(100, Math.round(Number(body.volume) || 0))
          );
          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: {
                ...current,
                volume: vol,
                isMuted: vol > 0 ? false : current.isMuted,
              },
            },
          };
        }

        case "vote_skip": {
          if (!current || current.trackId !== body.trackId) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const userId = auth.session.userId;
          if (current.userId === userId) {
            return {
              changed: false,
              result: {
                error: "Use Pull My Song to skip your own track.",
                status: 403,
              },
            };
          }
          if (draft.awayUsers.includes(userId)) {
            return {
              changed: false,
              result: {
                error: "Turn off Away mode before voting to skip.",
                status: 403,
              },
            };
          }

          const updatedSeenAt = { ...draft.userSeenAt, [userId]: now };
          const eligibleVoters = computeEligibleVoters(
            updatedSeenAt,
            draft.awayUsers,
            current.userId,
            now
          );
          const voteResult = evaluateSkipVoteToggle({
            currentVotes: current.skipVotes ?? [],
            voterId: userId,
            eligibleVoters,
          });

          if (voteResult.shouldSkip) {
            const shouldPickNext = isHostOnline(draft.hostSeenAt, now);
            const picked = shouldPickNext
              ? pickNextTrackFromState(draft, now, {
                  preserveVolumeFrom: current,
                })
              : {
                  nowPlaying: null,
                  queue: draft.queue,
                  lastPlayedAt: draft.lastPlayedAt,
                };
            return {
              changed: true,
              result: { ok: true, ignored: false },
              next: {
                nowPlaying: picked.nowPlaying,
                queue: picked.queue,
                lastPlayedAt: picked.lastPlayedAt,
                userSeenAt: updatedSeenAt,
                lastToast: createToast(
                  `Skipped "${current.title}" by vote (${voteResult.nextVotes.length}/${voteResult.threshold}).`,
                  "info",
                  now
                ),
              },
            };
          }

          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: {
                ...current,
                skipVotes: voteResult.nextVotes,
              },
              userSeenAt: updatedSeenAt,
            },
          };
        }

        case "pull_my_song": {
          if (!current || current.trackId !== body.trackId) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          if (current.userId !== auth.session.userId) {
            return {
              changed: false,
              result: {
                error: "Only the person who queued this song can pull it.",
                status: 403,
              },
            };
          }
          const shouldPickNext = isHostOnline(draft.hostSeenAt, now);
          const picked = shouldPickNext
            ? pickNextTrackFromState(draft, now, {
                preserveVolumeFrom: current,
              })
            : {
                nowPlaying: null,
                queue: draft.queue,
                lastPlayedAt: draft.lastPlayedAt,
              };
          const ownerName = getDisplayName(current.userId);
          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: picked.nowPlaying,
              queue: picked.queue,
              lastPlayedAt: picked.lastPlayedAt,
              lastToast: createToast(
                `${ownerName} pulled "${current.title}".`,
                "info",
                now
              ),
            },
          };
        }

        case "toggle_away": {
          const userId = auth.session.userId;
          const isCurrentlyAway = draft.awayUsers.includes(userId);
          const nextAwayUsers = isCurrentlyAway
            ? draft.awayUsers.filter((id) => id !== userId)
            : [...draft.awayUsers, userId];

          // Remove caller's skip vote if they just stepped away
          const nextCurrent =
            current && !isCurrentlyAway
              ? {
                  ...current,
                  skipVotes: (current.skipVotes ?? []).filter(
                    (id) => id !== userId
                  ),
                }
              : current;

          const nextStateBase = {
            ...draft,
            awayUsers: nextAwayUsers,
            nowPlaying: nextCurrent,
            userSeenAt: { ...draft.userSeenAt, [userId]: now },
          };

          // If returning user has queued tracks and soundbar is online & idle, start!
          if (
            isCurrentlyAway &&
            !nextCurrent &&
            isHostOnline(draft.hostSeenAt, now)
          ) {
            const picked = pickNextTrackFromState(nextStateBase, now);
            return {
              changed: true,
              result: { ok: true, ignored: false },
              next: {
                awayUsers: nextAwayUsers,
                nowPlaying: picked.nowPlaying,
                queue: picked.queue,
                lastPlayedAt: picked.lastPlayedAt,
                userSeenAt: nextStateBase.userSeenAt,
              },
            };
          }

          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              awayUsers: nextAwayUsers,
              nowPlaying: nextCurrent,
              userSeenAt: nextStateBase.userSeenAt,
            },
          };
        }

        default:
          return {
            changed: false,
            result: { error: "Unknown action type.", status: 400 },
          };
      }
    });

    if ("error" in outcome.result) {
      return NextResponse.json(
        { error: outcome.result.error },
        { status: outcome.result.status }
      );
    }

    return NextResponse.json(
      {
        ok: outcome.result.ok,
        ignored: outcome.result.ignored,
        version: outcome.state.version,
        state: toApiSnapshot(outcome.state, auth.session.userId),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process action.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
