import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  computeEligibleVoters,
  evaluateSkipVoteToggle,
} from "@/lib/scheduler";
import {
  bumpDailyStat,
  createToast,
  isHostOnline,
  mutateState,
  pickNextTrackFromState,
  toApiSnapshot,
} from "@/lib/stateService";
import { VOTE_REMOVE_THRESHOLD } from "@/lib/constants";
import { getDisplayName } from "@/lib/team";
import type { ActionPayload } from "@/lib/types";

const ADMIN_ONLY_ACTIONS = new Set([
  "started",
  "ended",
  "failed",
  "force_skip",
  "start_queue",
  "pin_next",
  "clear_queue",
  "toggle_fallback",
  "toggle_pause",
  "seek",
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
              dailyStats: current.isFallback
                ? draft.dailyStats
                : bumpDailyStat(draft.dailyStats, current.userId, "played", now),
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
                priorityTrackId: draft.priorityTrackId ?? null,
              };

          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: picked.nowPlaying,
              queue: picked.queue,
              lastPlayedAt: picked.lastPlayedAt,
              priorityTrackId: picked.priorityTrackId,
              dailyStats:
                body.type === "force_skip" && !current.isFallback
                  ? bumpDailyStat(
                      draft.dailyStats,
                      current.userId,
                      "skipped",
                      now
                    )
                  : draft.dailyStats,
              lastToast:
                body.type === "force_skip"
                  ? createToast(`Skipped "${current.title}".`, "info", now)
                  : draft.lastToast,
            },
          };
        }

        case "start_queue": {
          if (current) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const picked = pickNextTrackFromState(draft, now);
          if (!picked.nowPlaying) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: picked.nowPlaying,
              queue: picked.queue,
              lastPlayedAt: picked.lastPlayedAt,
              priorityTrackId: picked.priorityTrackId,
              hostSeenAt: now,
            },
          };
        }

        case "pin_next": {
          const track = draft.queue.find((t) => t.trackId === body.trackId);
          if (!track) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const isUnpinning = draft.priorityTrackId === body.trackId;
          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              priorityTrackId: isUnpinning ? null : body.trackId,
              lastToast: createToast(
                isUnpinning
                  ? `Unpinned "${track.title}".`
                  : `വാഴ pinned "${track.title}" to play next!`,
                "info",
                now
              ),
            },
          };
        }

        case "clear_queue": {
          if (draft.queue.length === 0) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const count = draft.queue.length;
          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              queue: [],
              priorityTrackId: null,
              lastToast: createToast(
                `വാഴ cleared ${count} queued ${count === 1 ? "song" : "songs"}.`,
                "warning",
                now
              ),
            },
          };
        }

        case "toggle_fallback": {
          const nextEnabled = !draft.fallbackEnabled;
          const nextDraft = { ...draft, fallbackEnabled: nextEnabled };

          if (
            nextEnabled &&
            !draft.nowPlaying &&
            draft.queue.length === 0 &&
            isHostOnline(draft.hostSeenAt, now)
          ) {
            const picked = pickNextTrackFromState(nextDraft, now);
            return {
              changed: true,
              result: { ok: true, ignored: false },
              next: {
                fallbackEnabled: true,
                nowPlaying: picked.nowPlaying,
                queue: picked.queue,
                lastPlayedAt: picked.lastPlayedAt,
                priorityTrackId: picked.priorityTrackId,
                lastToast: createToast(
                  "Never Silent enabled — playing chill radio.",
                  "success",
                  now
                ),
              },
            };
          }

          if (!nextEnabled && draft.nowPlaying?.isFallback) {
            return {
              changed: true,
              result: { ok: true, ignored: false },
              next: {
                fallbackEnabled: false,
                nowPlaying: null,
                lastToast: createToast("Never Silent disabled.", "info", now),
              },
            };
          }

          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              fallbackEnabled: nextEnabled,
              lastToast: createToast(
                nextEnabled
                  ? "Never Silent enabled — auto-plays chill radio when idle."
                  : "Never Silent disabled.",
                "info",
                now
              ),
            },
          };
        }

        case "failed": {
          if (!current || current.trackId !== body.trackId) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          // Prevent infinite stop/restart loops if a fallback radio track fails
          if (current.isFallback) {
            const hasQueued = draft.queue.length > 0;
            const shouldPickNext = isHostOnline(draft.hostSeenAt, now) && hasQueued;
            const picked = shouldPickNext
              ? pickNextTrackFromState(draft, now, {
                  preserveVolumeFrom: current,
                })
              : {
                  nowPlaying: null,
                  queue: draft.queue,
                  lastPlayedAt: draft.lastPlayedAt,
                  priorityTrackId: draft.priorityTrackId ?? null,
                };
            return {
              changed: true,
              result: { ok: true, ignored: false },
              next: {
                nowPlaying: picked.nowPlaying,
                queue: picked.queue,
                lastPlayedAt: picked.lastPlayedAt,
                priorityTrackId: picked.priorityTrackId,
                fallbackEnabled: hasQueued ? draft.fallbackEnabled : false,
                lastToast: createToast(
                  hasQueued
                    ? "Fallback track failed — switching to queued song."
                    : "Never Silent paused — YouTube blocked the fallback stream.",
                  "warning",
                  now
                ),
              },
            };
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

        case "seek": {
          if (!current || current.trackId !== body.trackId) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const rawPos = Number(body.positionSec);
          if (!Number.isFinite(rawPos)) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const maxDur =
            current.durationSec && current.durationSec > 0
              ? current.durationSec
              : null;
          const pos = Math.max(0, maxDur !== null ? Math.min(maxDur, rawPos) : rawPos);
          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: {
                ...current,
                elapsedBeforePauseSec: pos,
                startedAt: current.playerState === "playing" ? now : null,
              },
            },
          };
        }

        case "toggle_mute": {
          if (!current) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const userId = auth.session.userId;
          if (!auth.session.isAdmin && draft.awayUsers.includes(userId)) {
            return {
              changed: false,
              result: {
                error: "Turn off Away mode before muting.",
                status: 403,
              },
            };
          }
          const nextMuted = !current.isMuted;
          const actorName = getDisplayName(userId);
          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: {
                ...current,
                isMuted: nextMuted,
                mutedBy: nextMuted ? userId : null,
              },
              lastToast: createToast(
                `${actorName} ${nextMuted ? "muted" : "unmuted"} the soundbar.`,
                "info",
                now
              ),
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
                mutedBy: vol > 0 ? null : current.mutedBy ?? null,
              },
            },
          };
        }

        case "nudge_volume": {
          if (!current || current.trackId !== body.trackId) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const userId = auth.session.userId;
          if (draft.awayUsers.includes(userId)) {
            return {
              changed: false,
              result: {
                error: "Turn off Away mode before adjusting volume.",
                status: 403,
              },
            };
          }
          const delta = body.delta;
          if (delta !== 1 && delta !== -1) {
            return {
              changed: false,
              result: { error: "Volume step must be +1 or -1.", status: 400 },
            };
          }

          const nudges = { ...(current.volumeNudges ?? {}) };
          const prev = nudges[userId] ?? 0;
          const nextVal = prev + delta;

          if (nextVal > 10 || nextVal < -10) {
            return {
              changed: false,
              result: {
                error: `You've reached your ${delta > 0 ? "+10%" : "-10%"} limit for this song.`,
                status: 409,
              },
            };
          }

          const currentVol =
            typeof current.volume === "number" ? current.volume : 75;
          const nextVol = Math.max(10, Math.min(100, currentVol + delta));

          if (nextVol === currentVol && !current.isMuted) {
            return { changed: false, result: { ok: true, ignored: true } };
          }

          if (nextVal === 0) {
            delete nudges[userId];
          } else {
            nudges[userId] = nextVal;
          }

          const nextMuted = delta > 0 ? false : current.isMuted;
          const nextMutedBy = nextMuted ? current.mutedBy ?? null : null;
          const actorName = getDisplayName(userId);
          const hitCap = Math.abs(nextVal) === 10;

          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              nowPlaying: {
                ...current,
                volume: nextVol,
                isMuted: nextMuted,
                mutedBy: nextMutedBy,
                volumeNudges: nudges,
              },
              lastToast: hitCap
                ? createToast(
                    `${actorName} adjusted volume to ${nextVol}%.`,
                    "info",
                    now
                  )
                : draft.lastToast,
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
                dailyStats: current.isFallback
                  ? draft.dailyStats
                  : bumpDailyStat(
                      draft.dailyStats,
                      current.userId,
                      "skipped",
                      now
                    ),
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

        case "vote_remove": {
          const userId = auth.session.userId;
          const idx = draft.queue.findIndex((t) => t.trackId === body.trackId);
          if (idx === -1) {
            return { changed: false, result: { ok: true, ignored: true } };
          }
          const track = draft.queue[idx];
          if (track.userId === userId) {
            return {
              changed: false,
              result: {
                error: "Use the trash button to remove your own song.",
                status: 403,
              },
            };
          }
          if (draft.awayUsers.includes(userId)) {
            return {
              changed: false,
              result: {
                error: "Turn off Away mode before voting.",
                status: 403,
              },
            };
          }

          const currentVotes = Array.from(new Set(track.removeVotes ?? []));
          const alreadyVoted = currentVotes.includes(userId);
          const nextVotes = alreadyVoted
            ? currentVotes.filter((id) => id !== userId)
            : [...currentVotes, userId];

          const updatedSeenAt = { ...draft.userSeenAt, [userId]: now };

          if (nextVotes.length >= VOTE_REMOVE_THRESHOLD) {
            const nextQueue = [
              ...draft.queue.slice(0, idx),
              ...draft.queue.slice(idx + 1),
            ];
            return {
              changed: true,
              result: { ok: true, ignored: false },
              next: {
                queue: nextQueue,
                userSeenAt: updatedSeenAt,
                lastToast: createToast(
                  `Removed "${track.title}" from queue by vote (${nextVotes.length}/${VOTE_REMOVE_THRESHOLD}).`,
                  "info",
                  now
                ),
              },
            };
          }

          const nextQueue = draft.queue.map((item, i) =>
            i === idx ? { ...item, removeVotes: nextVotes } : item
          );
          return {
            changed: true,
            result: { ok: true, ignored: false },
            next: {
              queue: nextQueue,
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
