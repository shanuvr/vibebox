"use client";

import { useEffect, useState } from "react";
import {
  Loader2,
  Moon,
  Music2,
  Pause,
  SkipForward,
  Undo2,
} from "lucide-react";
import type { NowPlayingTrack, PublicProfile } from "@/lib/types";

interface NowPlayingCardProps {
  track: NowPlayingTrack | null;
  profiles: PublicProfile[];
  clockOffsetMs: number;
  hostOnline: boolean;
  currentUserId: string;
  isAway: boolean;
  skipThreshold: number;
  busyAction?: boolean;
  onVoteSkip?: () => void;
  onPullMySong?: () => void;
  onToggleAway?: () => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function NowPlayingCard({
  track,
  profiles,
  clockOffsetMs,
  hostOnline,
  currentUserId,
  isAway,
  skipThreshold,
  busyAction = false,
  onVoteSkip,
  onPullMySong,
  onToggleAway,
}: NowPlayingCardProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (
      !track ||
      track.playerState !== "playing" ||
      track.startedAt === null ||
      !hostOnline
    ) {
      return;
    }

    const immediate = window.setTimeout(() => setNowMs(Date.now()), 0);
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);

    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, [track, hostOnline]);

  if (!track) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/50 p-8 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800 text-zinc-400">
          <Music2 className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-medium text-zinc-200">
            Nothing playing right now
          </p>
          <p className="text-xs text-zinc-500">
            {hostOnline
              ? "Paste a YouTube link below to start the music!"
              : "Waiting for the Admin soundbar laptop to come online."}
          </p>
        </div>
        {onToggleAway && (
          <button
            type="button"
            disabled={busyAction}
            onClick={onToggleAway}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
              isAway
                ? "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/20"
                : "border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            {isAway ? "I'm Back" : "Step Out (Away)"}
          </button>
        )}
      </div>
    );
  }

  const elapsedSec =
    nowMs !== null &&
    track.playerState === "playing" &&
    track.startedAt !== null &&
    hostOnline
      ? (track.elapsedBeforePauseSec ?? 0) +
        Math.max(0, (nowMs + clockOffsetMs - track.startedAt) / 1000)
      : track.elapsedBeforePauseSec ?? 0;

  const owner = profiles.find((p) => p.id === track.userId);
  const isOwner = track.userId === currentUserId;
  const hasVotedSkip = (track.skipVotes ?? []).includes(currentUserId);
  const voteCount = (track.skipVotes ?? []).length;

  const duration = track.durationSec ?? 0;
  const clampedElapsed = duration > 0 ? Math.min(duration, elapsedSec) : elapsedSec;
  const progressPct = duration > 0 ? Math.min(100, (clampedElapsed / duration) * 100) : 0;
  const isLoading = track.playerState === "loading" || track.startedAt === null;

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4">
      <div className="flex items-center gap-3.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={track.thumbnail}
          alt={track.title}
          className="h-16 w-28 shrink-0 rounded-xl bg-zinc-950 object-cover ring-1 ring-zinc-800"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300 ring-1 ring-emerald-500/30">
              {isLoading ? (
                <>
                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  Loading on soundbar...
                </>
              ) : track.playerState === "paused" ? (
                <>
                  <Pause className="h-2.5 w-2.5" />
                  Paused
                </>
              ) : (
                "Now Playing"
              )}
            </span>
            {owner && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium text-zinc-100 ring-1 ring-white/15"
                style={{ backgroundColor: `${owner.color}28` }}
              >
                <span>{owner.avatar}</span>
                <span>{owner.name}</span>
              </span>
            )}
          </div>
          <h2 className="truncate text-sm font-semibold text-zinc-100 sm:text-base">
            {track.title}
          </h2>
          <p className="truncate text-xs text-zinc-400">{track.author}</p>
        </div>
      </div>

      <div className="space-y-1">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${
              isLoading ? "w-1/4 animate-pulse bg-amber-400/70" : "bg-emerald-400"
            }`}
            style={isLoading ? undefined : { width: `${progressPct}%` }}
          />
        </div>
        <div className="flex justify-between text-[11px] tabular-nums text-zinc-400">
          <span>{isLoading ? "Waiting for audio..." : formatTime(clampedElapsed)}</span>
          <span>{duration > 0 ? formatTime(duration) : "--:--"}</span>
        </div>
      </div>

      {(onVoteSkip || onPullMySong || onToggleAway) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800/80 pt-3">
          {isOwner && onPullMySong ? (
            <button
              type="button"
              disabled={busyAction}
              onClick={onPullMySong}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Pull My Song
            </button>
          ) : (
            onVoteSkip && (
              <button
                type="button"
                disabled={busyAction || isAway || skipThreshold === 0}
                onClick={onVoteSkip}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  hasVotedSkip
                    ? "border-red-500/50 bg-red-500/20 text-red-200 hover:bg-red-500/30"
                    : "border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
                }`}
              >
                <SkipForward className="h-3.5 w-3.5" />
                {skipThreshold === 0
                  ? "Skip (wait for team)"
                  : hasVotedSkip
                  ? `Undo Skip (${voteCount}/${skipThreshold})`
                  : `Vote Skip (${voteCount}/${skipThreshold})`}
              </button>
            )
          )}

          {onToggleAway && (
            <button
              type="button"
              disabled={busyAction}
              onClick={onToggleAway}
              className={`ml-auto inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition disabled:opacity-40 ${
                isAway
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                  : "border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              {isAway ? "I'm Back" : "Away"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
