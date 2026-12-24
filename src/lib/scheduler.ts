import {
  ACTIVE_USER_WINDOW_MS,
  ESTIMATED_TRACK_SEC,
  MAX_TRACK_DURATION_SEC,
  PIN_LOCKOUT_MS,
  PIN_MAX_ATTEMPTS,
  VOTE_SKIP_THRESHOLD,
} from "@/lib/constants";
import type {
  MyTurnState,
  NowPlayingTrack,
  PinAttemptRecord,
  QueuedTrack,
  ScheduledTrack,
} from "@/lib/types";

/**
 * Single-rule Least-Recently-Played (LRP) selector:
 * Picks the oldest queued track belonging to the non-away user who played
 * least recently (lastPlayedAt = 0 / missing goes FIRST).
 * Ties break by oldest track.createdAt.
 */
export function pickNextTrackIndex(
  queue: QueuedTrack[],
  lastPlayedAt: Record<string, number>,
  awayUsers: string[],
  priorityTrackId?: string | null
): number {
  const awaySet = new Set(awayUsers);

  if (priorityTrackId) {
    const pinnedIdx = queue.findIndex(
      (t) => t.trackId === priorityTrackId && !awaySet.has(t.userId)
    );
    if (pinnedIdx !== -1) {
      return pinnedIdx;
    }
  }

  let bestIndex = -1;
  let bestLastPlayed = Infinity;
  let bestCreatedAt = Infinity;

  for (let i = 0; i < queue.length; i++) {
    const track = queue[i];
    if (awaySet.has(track.userId)) continue;

    const userLastPlayed = lastPlayedAt[track.userId] ?? 0;
    if (
      userLastPlayed < bestLastPlayed ||
      (userLastPlayed === bestLastPlayed && track.createdAt < bestCreatedAt)
    ) {
      bestIndex = i;
      bestLastPlayed = userLastPlayed;
      bestCreatedAt = track.createdAt;
    }
  }

  return bestIndex;
}

/**
 * Computes remaining seconds of the currently playing song (capped at max duration).
 * When startedAt is null (buffering / ads), estimates one average track length.
 */
export function estimateNowPlayingRemainingSec(
  nowPlaying: NowPlayingTrack | null,
  nowMs: number
): number {
  if (!nowPlaying) return 0;

  const effectiveDuration =
    nowPlaying.durationSec && nowPlaying.durationSec > 0
      ? Math.min(nowPlaying.durationSec, MAX_TRACK_DURATION_SEC)
      : ESTIMATED_TRACK_SEC;

  if (nowPlaying.startedAt === null && nowPlaying.playerState === "loading") {
    return effectiveDuration;
  }

  const elapsed =
    nowPlaying.playerState === "playing" && nowPlaying.startedAt !== null
      ? (nowPlaying.elapsedBeforePauseSec ?? 0) +
        Math.max(0, (nowMs - nowPlaying.startedAt) / 1000)
      : nowPlaying.elapsedBeforePauseSec ?? 0;

  return Math.max(0, Math.round(effectiveDuration - elapsed));
}

/**
 * Simulates the LRP rule across a clone of queue[] and lastPlayedAt so every
 * user sees the exact, stable order their tracks will play + honest ~ETA.
 * Away users' tracks are kept at the bottom with position: null.
 */
export function computeUpNextSchedule(
  queue: QueuedTrack[],
  lastPlayedAt: Record<string, number>,
  awayUsers: string[],
  nowPlaying: NowPlayingTrack | null,
  nowMs: number,
  priorityTrackId?: string | null
): ScheduledTrack[] {
  const awaySet = new Set(awayUsers);
  const activePool = queue.filter((t) => !awaySet.has(t.userId));
  const awayPool = queue.filter((t) => awaySet.has(t.userId));

  const simLastPlayed: Record<string, number> = { ...lastPlayedAt };
  const simCountByUser: Record<string, number> = {};
  let simClock = Math.max(
    nowMs,
    ...Object.values(simLastPlayed).map((v) => (Number.isFinite(v) ? v : 0))
  );

  let cumulativeEtaSec = estimateNowPlayingRemainingSec(nowPlaying, nowMs);
  const scheduled: ScheduledTrack[] = [];
  const pool = [...activePool];
  let pendingPriority = priorityTrackId ?? null;

  let position = 1;
  while (pool.length > 0) {
    const idx = pickNextTrackIndex(pool, simLastPlayed, [], pendingPriority);
    if (idx === -1) break;

    const track = pool.splice(idx, 1)[0];
    const isPinnedNext = Boolean(
      pendingPriority && track.trackId === pendingPriority
    );
    if (isPinnedNext) {
      pendingPriority = null;
    }

    const userSongIndex = (simCountByUser[track.userId] ?? 0) + 1;
    simCountByUser[track.userId] = userSongIndex;

    scheduled.push({
      ...track,
      position,
      etaSec: Math.round(cumulativeEtaSec),
      isAway: false,
      round: userSongIndex,
      userSongIndex,
      isPinnedNext,
    });

    // Ensure next simulated pick moves this user strictly after everyone else
    simClock += 1;
    simLastPlayed[track.userId] = simClock;
    cumulativeEtaSec += Math.min(ESTIMATED_TRACK_SEC, MAX_TRACK_DURATION_SEC);
    position += 1;
  }

  for (const track of awayPool) {
    const userSongIndex = (simCountByUser[track.userId] ?? 0) + 1;
    simCountByUser[track.userId] = userSongIndex;
    scheduled.push({
      ...track,
      position: null,
      etaSec: null,
      isAway: true,
      round: null,
      userSongIndex,
    });
  }

  return scheduled;
}

export function computeMyTurn(
  nowPlaying: NowPlayingTrack | null,
  schedule: ScheduledTrack[],
  userId: string,
  awayUsers: string[]
): MyTurnState {
  const myQueued = schedule.filter((t) => t.userId === userId);
  if (nowPlaying && nowPlaying.userId === userId) {
    return { kind: "playing", title: nowPlaying.title };
  }

  if (awayUsers.includes(userId)) {
    return { kind: "away", queuedCount: myQueued.length };
  }

  const firstActive = myQueued.find((t) => t.position !== null);
  if (!firstActive || firstActive.position === null) {
    return { kind: "empty" };
  }

  if (firstActive.position === 1) {
    return {
      kind: "up_next",
      position: 1,
      etaSec: firstActive.etaSec ?? 0,
      queuedCount: myQueued.length,
    };
  }

  return {
    kind: "waiting",
    position: firstActive.position,
    etaSec: firstActive.etaSec ?? 0,
    songsAhead: firstActive.position - 1,
    queuedCount: myQueued.length,
  };
}

export function computeActiveUserIds(
  userSeenAt: Record<string, number>,
  nowMs: number
): string[] {
  return Object.entries(userSeenAt)
    .filter(
      ([, seenAt]) =>
        typeof seenAt === "number" && nowMs - seenAt <= ACTIVE_USER_WINDOW_MS
    )
    .map(([id]) => id);
}

export function computeEligibleVoters(
  userSeenAt: Record<string, number>,
  awayUsers: string[],
  ownerId: string | null,
  nowMs: number
): string[] {
  const awaySet = new Set(awayUsers);
  return computeActiveUserIds(userSeenAt, nowMs).filter(
    (id) => id !== ownerId && !awaySet.has(id)
  );
}

/**
 * Fixed 3-vote threshold to skip the currently playing song.
 */
export function computeSkipThreshold(eligibleCount: number): number {
  void eligibleCount;
  return VOTE_SKIP_THRESHOLD;
}

/**
 * Pure idempotent skip-vote toggle evaluated against the fixed 3-vote threshold.
 */
export function evaluateSkipVoteToggle(params: {
  currentVotes: string[];
  voterId: string;
  eligibleVoters: string[];
}): {
  nextVotes: string[];
  threshold: number;
  shouldSkip: boolean;
  added: boolean;
} {
  const validCurrent = Array.from(new Set(params.currentVotes));
  const alreadyVoted = validCurrent.includes(params.voterId);

  const nextVotes = alreadyVoted
    ? validCurrent.filter((id) => id !== params.voterId)
    : [...validCurrent, params.voterId];

  const threshold = VOTE_SKIP_THRESHOLD;
  const shouldSkip = nextVotes.length >= threshold;

  return {
    nextVotes,
    threshold,
    shouldSkip,
    added: !alreadyVoted,
  };
}

export function checkPinLockout(
  record: PinAttemptRecord | undefined,
  nowMs: number
): { locked: boolean; retryAfterSec: number } {
  if (!record || record.lockedUntil <= nowMs) {
    return { locked: false, retryAfterSec: 0 };
  }
  return {
    locked: true,
    retryAfterSec: Math.ceil((record.lockedUntil - nowMs) / 1000),
  };
}

export function recordPinFailure(
  record: PinAttemptRecord | undefined,
  nowMs: number
): PinAttemptRecord {
  const baseCount =
    record && record.lockedUntil <= nowMs ? record.count : 0;
  const nextCount = baseCount + 1;

  if (nextCount >= PIN_MAX_ATTEMPTS) {
    return {
      count: 0,
      lockedUntil: nowMs + PIN_LOCKOUT_MS,
    };
  }

  return {
    count: nextCount,
    lockedUntil: 0,
  };
}

