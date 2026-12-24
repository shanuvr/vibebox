import { describe, expect, it } from "vitest";
import {
  checkPinLockout,
  computeEligibleVoters,
  computeMyTurn,
  computeSkipThreshold,
  computeUpNextSchedule,
  evaluateSkipVoteToggle,
  pickNextTrackIndex,
  recordPinFailure,
} from "@/lib/scheduler";
import type { NowPlayingTrack, QueuedTrack } from "@/lib/types";

function makeTrack(
  trackId: string,
  userId: string,
  createdAt: number
): QueuedTrack {
  return {
    trackId,
    videoId: "dQw4w9WgXcQ",
    title: `Track ${trackId}`,
    author: "Artist",
    thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    userId,
    createdAt,
  };
}

function makeNowPlaying(
  userId: string,
  overrides?: Partial<NowPlayingTrack>
): NowPlayingTrack {
  return {
    ...makeTrack("np", userId, 100),
    playerState: "playing",
    startedAt: 1000,
    elapsedBeforePauseSec: 0,
    durationSec: 200,
    isMuted: false,
    volume: 75,
    skipVotes: [],
    previousLastPlayedAt: 0,
    ...overrides,
  };
}

describe("pickNextTrackIndex (LRP rule)", () => {
  it("picks never-played users (0) ahead of users who already played", () => {
    const queue = [
      makeTrack("a1", "uA", 10),
      makeTrack("a2", "uA", 20),
      makeTrack("b1", "uB", 30),
    ];
    const idx = pickNextTrackIndex(queue, { uA: 5000 }, []);
    expect(idx).toBe(2); // uB goes first because lastPlayedAt is 0
  });

  it("breaks ties among never-played users by oldest request createdAt", () => {
    const queue = [
      makeTrack("b1", "uB", 50),
      makeTrack("a1", "uA", 20),
      makeTrack("c1", "uC", 30),
    ];
    const idx = pickNextTrackIndex(queue, {}, []);
    expect(queue[idx].trackId).toBe("a1");
  });

  it("skips away users cleanly", () => {
    const queue = [makeTrack("a1", "uA", 10), makeTrack("b1", "uB", 20)];
    const idx = pickNextTrackIndex(queue, {}, ["uA"]);
    expect(queue[idx].trackId).toBe("b1");
  });

  it("returns -1 when everyone in queue is away or queue is empty", () => {
    expect(pickNextTrackIndex([], {}, [])).toBe(-1);
    expect(pickNextTrackIndex([makeTrack("a1", "uA", 10)], {}, ["uA"])).toBe(-1);
  });

  it("allows consecutive songs when only 1 user has songs queued", () => {
    const queue = [makeTrack("a1", "uA", 10), makeTrack("a2", "uA", 20)];
    const idx = pickNextTrackIndex(queue, { uA: 9999 }, []);
    expect(queue[idx].trackId).toBe("a1");
  });

  it("restores fairness cleanly on turn refund (previousLastPlayedAt)", () => {
    const queue = [makeTrack("a2", "uA", 15), makeTrack("b1", "uB", 20)];
    // Suppose uA failed and previousLastPlayedAt was 0, while uB already played at 100
    const refundedLastPlayedAt = { uA: 0, uB: 100 };
    const idx = pickNextTrackIndex(queue, refundedLastPlayedAt, []);
    expect(queue[idx].userId).toBe("uA");
  });
});

describe("computeUpNextSchedule & computeMyTurn", () => {
  it("interleaves users fairly with no back-to-back and accurate ~ETA", () => {
    const queue = [
      makeTrack("a1", "uA", 10),
      makeTrack("a2", "uA", 20),
      makeTrack("b1", "uB", 30),
      makeTrack("c1", "uC", 40),
    ];
    const nowPlaying = makeNowPlaying("uA", {
      startedAt: 1000,
      durationSec: 200,
    });
    const schedule = computeUpNextSchedule(
      queue,
      { uA: 1000 },
      [],
      nowPlaying,
      1000 + 50_000 // 50s elapsed -> 150s remaining
    );

    expect(schedule.map((t) => t.trackId)).toEqual(["b1", "c1", "a1", "a2"]);
    expect(schedule[0].position).toBe(1);
    expect(schedule[0].etaSec).toBe(150);
    expect(schedule[1].position).toBe(2);
    expect(schedule[1].etaSec).toBe(150 + 225);
    expect(schedule[2].position).toBe(3);

    expect(computeMyTurn(nowPlaying, schedule, "uA", []).kind).toBe("playing");
    expect(computeMyTurn(nowPlaying, schedule, "uB", []).kind).toBe("up_next");
    expect(computeMyTurn(nowPlaying, schedule, "uC", [])).toMatchObject({
      kind: "waiting",
      position: 2,
      songsAhead: 1,
    });
    expect(computeMyTurn(nowPlaying, schedule, "uD", []).kind).toBe("empty");
  });

  it("handles loading state (startedAt === null) without negative ETA", () => {
    const queue = [makeTrack("b1", "uB", 10)];
    const loadingNP = makeNowPlaying("uA", {
      playerState: "loading",
      startedAt: null,
      durationSec: null,
    });
    const schedule = computeUpNextSchedule(queue, { uA: 5000 }, [], loadingNP, 6000);
    expect(schedule[0].etaSec).toBe(225);
  });

  it("keeps away users' tracks visible at the end with null position", () => {
    const queue = [makeTrack("a1", "uA", 10), makeTrack("b1", "uB", 20)];
    const schedule = computeUpNextSchedule(queue, {}, ["uA"], null, 1000);
    expect(schedule[0]).toMatchObject({ trackId: "b1", position: 1, isAway: false });
    expect(schedule[1]).toMatchObject({ trackId: "a1", position: null, isAway: true });
    expect(computeMyTurn(null, schedule, "uA", ["uA"])).toEqual({
      kind: "away",
      queuedCount: 1,
    });
  });
});

describe("skip vote threshold & 30-min active window", () => {
  it("excludes owner, away users, and stale (>30m) users", () => {
    const now = 60 * 60 * 1000;
    const userSeenAt = {
      u1: now - 1_000, // owner (excluded)
      u2: now - 5 * 60_000, // active
      u3: now - 29 * 60_000, // active (just inside 30m)
      u4: now - 1_000, // away (excluded)
      u5: now - 31 * 60_000, // stale (excluded)
    };
    const eligible = computeEligibleVoters(userSeenAt, ["u4"], "u1", now);
    expect(eligible.sort()).toEqual(["u2", "u3"]);
  });

  it("scales threshold cleanly across 0..7 eligible listeners", () => {
    expect(computeSkipThreshold(0)).toBe(0);
    expect(computeSkipThreshold(1)).toBe(1);
    expect(computeSkipThreshold(2)).toBe(2);
    expect(computeSkipThreshold(3)).toBe(2);
    expect(computeSkipThreshold(4)).toBe(2);
    expect(computeSkipThreshold(5)).toBe(3);
    expect(computeSkipThreshold(6)).toBe(3);
    expect(computeSkipThreshold(7)).toBe(4);
  });
});

describe("evaluateSkipVoteToggle", () => {
  it("toggles vote idempotently and triggers skip at threshold", () => {
    const eligible = ["u2", "u3", "u4", "u5", "u6"]; // threshold = 3

    const v1 = evaluateSkipVoteToggle({
      currentVotes: [],
      voterId: "u2",
      eligibleVoters: eligible,
    });
    expect(v1.nextVotes).toEqual(["u2"]);
    expect(v1.shouldSkip).toBe(false);
    expect(v1.added).toBe(true);

    // Toggling again removes vote instead of double-counting
    const undo = evaluateSkipVoteToggle({
      currentVotes: v1.nextVotes,
      voterId: "u2",
      eligibleVoters: eligible,
    });
    expect(undo.nextVotes).toEqual([]);
    expect(undo.added).toBe(false);

    // 3rd distinct eligible vote triggers skip
    const v3 = evaluateSkipVoteToggle({
      currentVotes: ["u2", "u3"],
      voterId: "u4",
      eligibleVoters: eligible,
    });
    expect(v3.threshold).toBe(3);
    expect(v3.shouldSkip).toBe(true);
  });

  it("drops stale votes from users who are no longer eligible (e.g. went Away)", () => {
    const res = evaluateSkipVoteToggle({
      currentVotes: ["u2", "u_away"],
      voterId: "u3",
      eligibleVoters: ["u2", "u3", "u4", "u5", "u6"],
    });
    expect(res.nextVotes).toEqual(["u2", "u3"]);
    expect(res.shouldSkip).toBe(false);
  });
});

describe("PIN lockout (5 tries / 5 minutes)", () => {
  it("locks profile on the 5th consecutive wrong attempt", () => {
    const start = 100_000;
    let rec = undefined;
    for (let i = 0; i < 4; i++) {
      rec = recordPinFailure(rec, start);
      expect(checkPinLockout(rec, start).locked).toBe(false);
    }
    rec = recordPinFailure(rec, start);
    const lock = checkPinLockout(rec, start);
    expect(lock.locked).toBe(true);
    expect(lock.retryAfterSec).toBe(300);
    // Unlocks after 5 minutes
    expect(checkPinLockout(rec, start + 300_000).locked).toBe(false);
  });
});

