import { randomUUID } from "node:crypto";
import { connectDB, OfficeStateModel } from "@/lib/db";
import {
  computeActiveUserIds,
  computeEligibleVoters,
  computeMyTurn,
  computeSkipThreshold,
  computeUpNextSchedule,
  pickNextTrackIndex,
} from "@/lib/scheduler";
import {
  FALLBACK_USER_ID,
  HOST_ONLINE_WINDOW_MS,
  IDLE_FALLBACK_TRACKS,
} from "@/lib/constants";
import type {
  ApiStateSnapshot,
  DailyStatsDoc,
  NowPlayingTrack,
  OfficeStateDoc,
  QueuedTrack,
  ToastMessage,
  UserDailyStats,
} from "@/lib/types";

const STATE_ID = "office" as const;
const MAX_CONFLICT_RETRIES = 5;
const USER_HEARTBEAT_WRITE_GAP_MS = 60_000; // avoid DB write on every 10s poll

export function getTodayKey(now = Date.now()): string {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function normalizeDailyStats(
  stats: DailyStatsDoc | undefined,
  now = Date.now()
): DailyStatsDoc {
  const today = getTodayKey(now);
  if (!stats || stats.date !== today || !stats.byUser) {
    return { date: today, byUser: {} };
  }
  return stats;
}

export function bumpDailyStat(
  stats: DailyStatsDoc | undefined,
  userId: string,
  field: keyof UserDailyStats,
  now = Date.now()
): DailyStatsDoc {
  if (!userId || userId === FALLBACK_USER_ID) {
    return normalizeDailyStats(stats, now);
  }
  const base = normalizeDailyStats(stats, now);
  const prev = base.byUser[userId] ?? { queued: 0, played: 0, skipped: 0 };
  return {
    date: base.date,
    byUser: {
      ...base.byUser,
      [userId]: {
        ...prev,
        [field]: (prev[field] ?? 0) + 1,
      },
    },
  };
}

export function createInitialState(now = Date.now()): OfficeStateDoc {
  return {
    _id: STATE_ID,
    version: 1,
    hostSeenAt: null,
    nowPlaying: null,
    queue: [],
    lastPlayedAt: {},
    awayUsers: [],
    userSeenAt: {},
    pinAttempts: {},
    lastToast: null,
    priorityTrackId: null,
    fallbackEnabled: false,
    dailyStats: { date: getTodayKey(now), byUser: {} },
    updatedAt: new Date(now),
  };
}

export function isHostOnline(
  hostSeenAt: number | null,
  now = Date.now()
): boolean {
  if (typeof hostSeenAt !== "number") return false;
  return now - hostSeenAt < HOST_ONLINE_WINDOW_MS;
}

export function createToast(
  message: string,
  tone: ToastMessage["tone"] = "info",
  now = Date.now()
): ToastMessage {
  return {
    id: randomUUID(),
    message,
    tone,
    createdAt: now,
  };
}

/**
 * Picks the next track using the single-rule Least-Recently-Played (LRP) engine.
 * Saves previousLastPlayedAt so blocked YouTube videos can refund the user's turn.
 */
export function pickNextTrackFromState(
  state: OfficeStateDoc,
  now: number,
  options?: { preserveVolumeFrom?: NowPlayingTrack | null }
): {
  nowPlaying: NowPlayingTrack | null;
  queue: QueuedTrack[];
  lastPlayedAt: Record<string, number>;
  priorityTrackId: string | null;
} {
  const nextIndex = pickNextTrackIndex(
    state.queue ?? [],
    state.lastPlayedAt ?? {},
    state.awayUsers ?? [],
    state.priorityTrackId ?? null
  );

  const prevNP = options?.preserveVolumeFrom;

  if (nextIndex === -1) {
    if (state.fallbackEnabled && IDLE_FALLBACK_TRACKS.length > 0) {
      const prevVideoId = prevNP?.isFallback ? prevNP.videoId : null;
      const prevIdx = IDLE_FALLBACK_TRACKS.findIndex(
        (t) => t.videoId === prevVideoId
      );
      const nextFallback =
        IDLE_FALLBACK_TRACKS[(prevIdx + 1) % IDLE_FALLBACK_TRACKS.length];

      return {
        nowPlaying: {
          trackId: `fallback-${nextFallback.videoId}-${now}`,
          videoId: nextFallback.videoId,
          title: nextFallback.title,
          author: nextFallback.author,
          thumbnail: nextFallback.thumbnail,
          userId: FALLBACK_USER_ID,
          createdAt: now,
          playerState: "loading",
          startedAt: null,
          elapsedBeforePauseSec: 0,
          durationSec: null,
          isMuted: prevNP?.isMuted ?? false,
          mutedBy: prevNP?.isMuted ? prevNP.mutedBy ?? null : null,
          volume: prevNP?.volume ?? 75,
          skipVotes: [],
          previousLastPlayedAt: 0,
          isFallback: true,
        },
        queue: state.queue ?? [],
        lastPlayedAt: { ...(state.lastPlayedAt ?? {}) },
        priorityTrackId: null,
      };
    }

    return {
      nowPlaying: null,
      queue: state.queue ?? [],
      lastPlayedAt: { ...(state.lastPlayedAt ?? {}) },
      priorityTrackId: null,
    };
  }

  const nextTrack = state.queue[nextIndex];
  const remaining = [
    ...state.queue.slice(0, nextIndex),
    ...state.queue.slice(nextIndex + 1),
  ];

  const prevLastPlayed = state.lastPlayedAt?.[nextTrack.userId] ?? 0;
  const nextLastPlayedAt: Record<string, number> = {
    ...(state.lastPlayedAt ?? {}),
    [nextTrack.userId]: now,
  };

  const clearedPriority =
    state.priorityTrackId && state.priorityTrackId === nextTrack.trackId
      ? null
      : state.priorityTrackId ?? null;

  const nowPlaying: NowPlayingTrack = {
    ...nextTrack,
    playerState: "loading",
    startedAt: null,
    elapsedBeforePauseSec: 0,
    durationSec: null,
    isMuted: prevNP?.isMuted ?? false,
    mutedBy: prevNP?.isMuted ? prevNP.mutedBy ?? null : null,
    volume: prevNP?.volume ?? 75,
    skipVotes: [],
    previousLastPlayedAt: prevLastPlayed,
    isFallback: false,
  };

  return {
    nowPlaying,
    queue: remaining,
    lastPlayedAt: nextLastPlayedAt,
    priorityTrackId: clearedPriority,
  };
}

export async function getOrCreateState(): Promise<OfficeStateDoc> {
  await connectDB();
  const existing = await OfficeStateModel.findById(STATE_ID).lean<OfficeStateDoc>();
  if (existing) return existing;

  const initial = createInitialState();
  try {
    await OfficeStateModel.create(initial);
    return initial;
  } catch {
    const retry = await OfficeStateModel.findById(STATE_ID).lean<OfficeStateDoc>();
    if (retry) return retry;
    throw new Error("Failed to initialize office state document.");
  }
}

/**
 * Updates hostSeenAt (for /host polls) and/or throttled userSeenAt[userId]
 * without bumping version — so phones don't re-download full state on heartbeats.
 */
export async function touchHeartbeat(
  userId: string,
  options?: { isHost?: boolean; now?: number }
): Promise<OfficeStateDoc> {
  const now = options?.now ?? Date.now();
  const current = await getOrCreateState();
  const patch: Record<string, number> = {};

  if (options?.isHost) {
    patch.hostSeenAt = now;
  }

  const lastSeen = current.userSeenAt?.[userId] ?? 0;
  if (now - lastSeen > USER_HEARTBEAT_WRITE_GAP_MS) {
    patch[`userSeenAt.${userId}`] = now;
  }

  if (Object.keys(patch).length === 0) {
    return current;
  }

  const updated = await OfficeStateModel.findByIdAndUpdate(
    STATE_ID,
    { $set: patch },
    { returnDocument: "after", lean: true }
  );
  return (updated as OfficeStateDoc | null) ?? current;
}

export type MutateResult<T> = {
  state: OfficeStateDoc;
  result: T;
  changed: boolean;
};

/**
 * Atomic optimistic-concurrency updater for the single state document.
 * Automatically retries on version conflicts so two simultaneous requests
 * can never corrupt the queue or double-skip a track.
 */
export async function mutateState<T>(
  mutator: (
    draft: OfficeStateDoc,
    now: number
  ) => { changed: boolean; result: T; next?: Partial<OfficeStateDoc> }
): Promise<MutateResult<T>> {
  await connectDB();

  for (let attempt = 0; attempt < MAX_CONFLICT_RETRIES; attempt++) {
    const current = await getOrCreateState();
    const now = Date.now();
    const draft: OfficeStateDoc = {
      ...current,
      queue: [...(current.queue ?? [])],
      awayUsers: [...(current.awayUsers ?? [])],
      lastPlayedAt: { ...(current.lastPlayedAt ?? {}) },
      userSeenAt: { ...(current.userSeenAt ?? {}) },
      pinAttempts: { ...(current.pinAttempts ?? {}) },
      nowPlaying: current.nowPlaying
        ? {
            ...current.nowPlaying,
            skipVotes: [...(current.nowPlaying.skipVotes ?? [])],
          }
        : null,
    };

    const outcome = mutator(draft, now);
    if (!outcome.changed) {
      return { state: current, result: outcome.result, changed: false };
    }

    const patch: Partial<OfficeStateDoc> = {
      ...(outcome.next ?? {}),
      updatedAt: new Date(now),
    };

    const updated = await OfficeStateModel.findOneAndUpdate(
      { _id: STATE_ID, version: current.version },
      {
        $set: patch,
        $inc: { version: 1 },
      },
      { returnDocument: "after", lean: true }
    );

    if (updated) {
      return {
        state: updated as OfficeStateDoc,
        result: outcome.result,
        changed: true,
      };
    }
  }

  throw new Error("Could not update queue due to concurrent edits. Please try again.");
}

export function toApiSnapshot(
  state: OfficeStateDoc,
  callerUserId: string,
  now = Date.now()
): ApiStateSnapshot {
  const awayUsers = state.awayUsers ?? [];
  const lastPlayedAt = state.lastPlayedAt ?? {};
  const userSeenAt = state.userSeenAt ?? {};
  const queue = state.queue ?? [];
  const nowPlaying = state.nowPlaying ?? null;

  const upNext = computeUpNextSchedule(
    queue,
    lastPlayedAt,
    awayUsers,
    nowPlaying,
    now,
    state.priorityTrackId ?? null
  );
  const myTurn = computeMyTurn(nowPlaying, upNext, callerUserId, awayUsers);
  const activeUserIds = computeActiveUserIds(userSeenAt, now);
  const eligibleVoters = computeEligibleVoters(
    userSeenAt,
    awayUsers,
    nowPlaying?.userId ?? null,
    now
  );
  const skipThreshold = computeSkipThreshold(eligibleVoters.length);

  return {
    unchanged: false,
    version: state.version,
    hostOnline: isHostOnline(state.hostSeenAt, now),
    hostSeenAt: state.hostSeenAt ?? null,
    nowPlaying,
    queue,
    upNext,
    myTurn,
    activeUserIds,
    eligibleCount: eligibleVoters.length,
    skipThreshold,
    awayUsers,
    lastPlayedAt,
    userSeenAt,
    lastToast: state.lastToast ?? null,
    priorityTrackId: state.priorityTrackId ?? null,
    fallbackEnabled: Boolean(state.fallbackEnabled),
    dailyStats: normalizeDailyStats(state.dailyStats, now),
    serverTime: now,
  };
}
