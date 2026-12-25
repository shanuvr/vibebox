"use client";

import { useEffect, useState } from "react";
import {
  Loader2,
  Moon,
  Music2,
  Pause,
  SkipForward,
  Undo2,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import { MemberAvatar } from "@/components/MemberAvatar";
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
  onNudgeVolume?: (delta: 1 | -1) => void;
  onToggleMute?: () => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function MutedPreviewFrame({
  videoId,
  title,
  startSec,
}: {
  videoId: string;
  title: string;
  startSec: number;
}) {
  const [lockedStart] = useState(() => Math.max(0, Math.floor(startSec)));
  return (
    <iframe
      src={`https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&controls=0&rel=0&playsinline=1&modestbranding=1&start=${lockedStart}`}
      title={`Muted preview of ${title}`}
      allow="autoplay; encrypted-media"
      className="pointer-events-none h-full w-full"
    />
  );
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
  onNudgeVolume,
  onToggleMute,
}: NowPlayingCardProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);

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
      <div className="neu-r-lg flex min-w-0 flex-col items-center justify-center gap-3 rounded-[28px] px-5 py-7 text-center sm:gap-3.5 sm:rounded-[36px] sm:p-9">
        <div className="neu-in-md flex h-14 w-14 items-center justify-center rounded-full text-[#8D8A85]">
          <Music2 className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <p className="text-base font-extrabold tracking-[-0.02em] text-[#1A1A1A]">
            Nothing playing right now
          </p>
          <p className="text-xs font-medium text-[#5F5C57]">
            {hostOnline
              ? "Tap + Add Song in Up Next to start the music."
              : "Waiting for വാഴ soundbar laptop to come online."}
          </p>
        </div>
        {onToggleAway && (
          <button
            type="button"
            disabled={busyAction}
            onClick={onToggleAway}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition disabled:opacity-40 ${
              isAway
                ? "neu-in-sm text-[#E8481C]"
                : "neu-btn text-[#5F5C57]"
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

  const isPlayingLive =
    !isLoading && track.playerState === "playing" && hostOnline;
  const currentVol = typeof track.volume === "number" ? track.volume : 75;
  const mutedByProfile = track.mutedBy
    ? profiles.find((p) => p.id === track.mutedBy)
    : undefined;
  const mutedByLabel = track.isMuted
    ? track.mutedBy === currentUserId
      ? "Muted by You"
      : mutedByProfile
      ? `Muted by ${mutedByProfile.name}`
      : "Muted"
    : null;
  const myNudge = track.volumeNudges?.[currentUserId] ?? 0;
  const canNudgeDown = !isAway && !isLoading && myNudge > -10 && currentVol > 10;
  const canNudgeUp = !isAway && !isLoading && myNudge < 10 && currentVol < 100;
  const leftDown = Math.max(0, 10 + myNudge);
  const leftUp = Math.max(0, 10 - myNudge);
  const showVideoPreview = previewTrackId === track.trackId && !isLoading;
  // Re-syncs the muted preview iframe automatically whenever Host seeks
  const previewAnchorKey = `${track.trackId}:${Math.round(
    track.elapsedBeforePauseSec ?? 0
  )}:${track.startedAt ?? "p"}`;

  const handleToggleVideoPreview = () => {
    if (showVideoPreview) {
      setPreviewTrackId(null);
    } else {
      setPreviewTrackId(track.trackId);
    }
  };

  return (
    <div
      className={`flex min-w-0 flex-col gap-4 rounded-[28px] p-4 transition sm:gap-5 sm:rounded-[36px] sm:p-6 ${
        isOwner ? "neu-playing-mine" : "neu-r-lg"
      }`}
    >
      {showVideoPreview && (
        <div className="neu-in-md relative aspect-video max-h-[34dvh] w-full overflow-hidden rounded-2xl p-1.5">
          <div className="relative h-full w-full overflow-hidden rounded-xl bg-black">
            <MutedPreviewFrame
              key={previewAnchorKey}
              videoId={track.videoId}
              title={track.title}
              startSec={clampedElapsed}
            />
            <span className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
              <VolumeX className="h-3 w-3" />
              Muted Preview
            </span>
          </div>
        </div>
      )}

      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
        <div
          className={`neu-in-md shrink-0 overflow-hidden rounded-2xl p-1 sm:p-1.5 ${
            isOwner ? "ring-2 ring-[#E8481C]/40" : ""
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={track.thumbnail}
            alt={track.title}
            className="h-14 w-24 rounded-xl object-cover sm:h-16 sm:w-28"
          />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {isOwner ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8481C] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-white shadow-[2px_2px_6px_rgba(201,58,18,0.35)]">
                <span className={`eq-bars-xs ${isPlayingLive ? "" : "eq-paused"}`}>
                  <span className="eq-bar" />
                  <span className="eq-bar" />
                  <span className="eq-bar" />
                </span>
                {track.playerState === "paused" ? "Your Song · Paused" : "Your Song Live"}
              </span>
            ) : (
              <span className="neu-in-sm inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#E8481C]">
                {isLoading ? (
                  <>
                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                    Loading...
                  </>
                ) : track.playerState === "paused" ? (
                  <>
                    <Pause className="h-2.5 w-2.5" />
                    Paused
                  </>
                ) : (
                  <>
                    <span className="eq-bars-xs">
                      <span className="eq-bar" />
                      <span className="eq-bar" />
                      <span className="eq-bar" />
                    </span>
                    Now Playing
                  </>
                )}
              </span>
            )}
            {track.isFallback ? (
              <span className="neu-r-sm inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold text-[#5F5C57]">
                <span>📻</span>
                <span>പാട്ടുപെട്ടി Radio (Auto)</span>
              </span>
            ) : (
              owner && (
                <span
                  className="neu-r-sm inline-flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-[10px] font-bold text-[#1A1A1A]"
                  style={{ border: `1px solid ${owner.color}66` }}
                >
                  <MemberAvatar profile={owner} size="sm" />
                  <span>{isOwner ? "Queued by You" : `Queued by ${owner.name}`}</span>
                </span>
              )
            )}
          </div>
          <h2 className="truncate text-base font-extrabold tracking-[-0.03em] text-[#1A1A1A] sm:text-lg">
            {track.title}
          </h2>
          <p className="truncate text-xs font-medium text-[#5F5C57]">{track.author}</p>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="neu-in-sm relative h-2.5 w-full overflow-hidden rounded-full">
          <div
            className={`relative h-full rounded-full transition-[width] duration-300 ${
              isLoading ? "w-1/4 animate-pulse bg-[#E8481C]/60" : "bg-[#E8481C]"
            }`}
            style={isLoading ? undefined : { width: `${progressPct}%` }}
          >
            {isOwner && isPlayingLive && progressPct > 2 && (
              <span
                aria-hidden="true"
                className="absolute right-0 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(232,72,28,0.9)]"
              />
            )}
          </div>
        </div>
        <div className="flex justify-between text-[11px] font-semibold tabular-nums text-[#8D8A85]">
          <span>{isLoading ? "Waiting for audio..." : formatTime(clampedElapsed)}</span>
          <span>{duration > 0 ? formatTime(duration) : "--:--"}</span>
        </div>
      </div>

      {(onVoteSkip || onPullMySong || onToggleAway) && (
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {isOwner && onPullMySong ? (
            <button
              type="button"
              disabled={busyAction}
              onClick={onPullMySong}
              className="neu-btn-accent inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Pull My Song
            </button>
          ) : (
            onVoteSkip && (
              <button
                type="button"
                disabled={busyAction || isAway}
                onClick={onVoteSkip}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  hasVotedSkip
                    ? "neu-btn-accent"
                    : "neu-btn text-[#1A1A1A]"
                }`}
              >
                <SkipForward className="h-3.5 w-3.5" />
                {hasVotedSkip
                  ? `Undo Skip (${voteCount}/${skipThreshold || 3})`
                  : `Vote Skip (${voteCount}/${skipThreshold || 3})`}
              </button>
            )
          )}

          <button
            type="button"
            disabled={isLoading}
            onClick={handleToggleVideoPreview}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              showVideoPreview
                ? "neu-in-sm text-[#E8481C]"
                : "neu-btn text-[#5F5C57]"
            }`}
            title={
              showVideoPreview
                ? "Hide muted video preview"
                : "Watch muted video synced to playback"
            }
          >
            {showVideoPreview ? (
              <>
                <VideoOff className="h-3.5 w-3.5" />
                Hide Video
              </>
            ) : (
              <>
                <Video className="h-3.5 w-3.5" />
                Watch Video
              </>
            )}
          </button>

          {(onNudgeVolume || onToggleMute) && (
            <div className="flex flex-col items-center gap-0.5">
              <div className="neu-in-sm inline-flex items-center gap-0.5 rounded-full p-0.5">
                {onToggleMute && (
                  <button
                    type="button"
                    disabled={isAway || isLoading}
                    onClick={onToggleMute}
                    aria-label={track.isMuted ? "Unmute soundbar" : "Mute soundbar"}
                    title={
                      track.isMuted
                        ? `${mutedByLabel ?? "Muted"} — Click to unmute`
                        : "Mute soundbar"
                    }
                    className={`flex h-7 w-7 items-center justify-center rounded-full transition-all duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 ${
                      track.isMuted
                        ? "neu-in-sm text-[#C93A12] hover:opacity-90"
                        : "neu-btn text-[#5F5C57]"
                    }`}
                  >
                    {track.isMuted ? (
                      <VolumeX className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
                {onNudgeVolume && (
                  <>
                    <button
                      type="button"
                      disabled={!canNudgeDown}
                      onClick={() => onNudgeVolume(-1)}
                      aria-label="Decrease volume by 1%"
                      title={
                        myNudge <= -10
                          ? "Reached −10% limit on this song"
                          : currentVol <= 10
                          ? "Already at minimum (10%)"
                          : `−1% (${leftDown} left)`
                      }
                      className="neu-btn flex h-7 w-7 items-center justify-center rounded-full text-sm font-extrabold leading-none text-[#5F5C57] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      −
                    </button>
                    <span
                      className={`inline-flex min-w-[38px] items-center justify-center px-1 text-[10px] font-extrabold tabular-nums ${
                        track.isMuted ? "text-[#C93A12]" : "text-[#1A1A1A]"
                      }`}
                      title={
                        myNudge !== 0
                          ? `Your adjustment on this song: ${myNudge > 0 ? `+${myNudge}` : myNudge}%`
                          : "Volume (±10% per song)"
                      }
                    >
                      {track.isMuted ? "0%" : `${currentVol}%`}
                    </span>
                    <button
                      type="button"
                      disabled={!canNudgeUp}
                      onClick={() => onNudgeVolume(1)}
                      aria-label="Increase volume by 1%"
                      title={
                        myNudge >= 10
                          ? "Reached +10% limit on this song"
                          : currentVol >= 100
                          ? "Already at max (100%)"
                          : `+1% (${leftUp} left)`
                      }
                      className="neu-btn flex h-7 w-7 items-center justify-center rounded-full text-sm font-extrabold leading-none text-[#5F5C57] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      +
                    </button>
                  </>
                )}
              </div>
              <span
                aria-hidden={!mutedByLabel}
                className={`h-3.5 text-[10px] leading-none font-bold text-[#C93A12] transition-opacity duration-150 ${
                  mutedByLabel
                    ? "opacity-100"
                    : "pointer-events-none opacity-0"
                }`}
              >
                {mutedByLabel ?? "\u00A0"}
              </span>
            </div>
          )}

          {onToggleAway && (
            <button
              type="button"
              disabled={busyAction}
              onClick={onToggleAway}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition disabled:opacity-40 sm:ml-auto sm:px-4 ${
                isAway
                  ? "neu-in-sm text-[#E8481C]"
                  : "neu-btn text-[#5F5C57]"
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
