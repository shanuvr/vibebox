"use client";

import { useState } from "react";
import {
  Info,
  ListMusic,
  Loader2,
  Plus,
  ThumbsDown,
  Trash2,
  Zap,
} from "lucide-react";
import { MemberAvatar } from "@/components/MemberAvatar";
import { deleteTrack, sendAction } from "@/lib/apiClient";
import { VOTE_REMOVE_THRESHOLD } from "@/lib/constants";
import type { PublicProfile, ScheduledTrack } from "@/lib/types";

interface TurnQueuePanelProps {
  upNext: ScheduledTrack[];
  profiles: PublicProfile[];
  currentUserId: string;
  isAdmin?: boolean;
  isAway?: boolean;
  onAddClick?: () => void;
  onChanged: () => void;
}

function formatEta(etaSec: number | null): string {
  if (etaSec === null) return "Paused";
  if (etaSec < 60) return "< 1m";
  return `~${Math.round(etaSec / 60)}m`;
}

function ordinal(n: number): string {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return `${n}th`;
}

export function TurnQueuePanel({
  upNext,
  profiles,
  currentUserId,
  isAdmin = false,
  isAway = false,
  onAddClick,
  onChanged,
}: TurnQueuePanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showFairInfo, setShowFairInfo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async (trackId: string) => {
    setBusyId(trackId);
    setError(null);
    try {
      await deleteTrack(trackId);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete track.");
    } finally {
      setBusyId(null);
    }
  };

  const handlePinNext = async (trackId: string) => {
    setBusyId(trackId);
    setError(null);
    try {
      await sendAction({ type: "pin_next", trackId });
      onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not pin track next."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleClearQueue = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 3500);
      return;
    }
    setClearing(true);
    setConfirmClear(false);
    setError(null);
    try {
      await sendAction({ type: "clear_queue" });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear queue.");
    } finally {
      setClearing(false);
    }
  };

  const handleVoteRemove = async (trackId: string) => {
    setBusyId(trackId);
    setError(null);
    try {
      await sendAction({ type: "vote_remove", trackId });
      onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not vote to remove track."
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="neu-r-lg flex h-full min-h-[220px] min-w-0 flex-col gap-3 overflow-hidden rounded-[24px] p-3.5 sm:rounded-[28px] sm:p-4 lg:min-h-0">
      <div className="flex shrink-0 items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#5F5C57]">
            Up Next ({upNext.length})
          </h2>
          <button
            type="button"
            onClick={() => setShowFairInfo((prev) => !prev)}
            aria-expanded={showFairInfo}
            className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-[#8D8A85] transition hover:text-[#E8481C]"
            title="How Fair Turns ordering works"
          >
            <Info className="h-3 w-3" />
            <span className="hidden sm:inline">Fair Turns</span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isAdmin && upNext.length > 0 && (
            <button
              type="button"
              disabled={clearing}
              onClick={() => void handleClearQueue()}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[10px] font-bold transition disabled:opacity-40 ${
                confirmClear
                  ? "bg-[#C93A12] text-white"
                  : "neu-btn text-[#5F5C57]"
              }`}
              title="Clear all queued songs"
            >
              {clearing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : confirmClear ? (
                "Confirm?"
              ) : (
                "Clear"
              )}
            </button>
          )}
          {onAddClick && (
            <button
              type="button"
              onClick={onAddClick}
              className={`neu-btn-accent inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold ${
                upNext.length === 0 ? "neu-cta-pulse" : ""
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              Add Song
            </button>
          )}
        </div>
      </div>

      {showFairInfo && (
        <div className="neu-in-sm shrink-0 rounded-2xl px-3.5 py-2.5 text-[11px] leading-relaxed font-medium text-[#5F5C57]">
          <strong className="text-[#1A1A1A]">1 song per round:</strong> New
          listeners join <strong className="text-[#1A1A1A]">Round 1</strong>{" "}
          ahead of anyone&apos;s 2nd or 3rd song — so nobody hijacks the queue.
        </div>
      )}

      {error && (
        <p className="shrink-0 text-xs font-semibold text-[#C93A12]">{error}</p>
      )}

      {upNext.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2.5 py-6 text-center">
          <div className="neu-in-sm flex h-11 w-11 items-center justify-center rounded-full text-[#8D8A85]">
            <ListMusic className="h-5 w-5" />
          </div>
          <p className="text-sm font-bold text-[#1A1A1A]">Queue is empty</p>
          <p className="max-w-[200px] text-xs font-medium text-[#8D8A85]">
            Search YouTube or paste a Spotify link to queue a song.
          </p>
          {onAddClick && (
            <button
              type="button"
              onClick={onAddClick}
              className="neu-btn-accent neu-cta-pulse mt-1 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Song
            </button>
          )}
        </div>
      ) : (
        <ul className="neu-scroll flex min-w-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5 sm:pr-1 lg:min-h-0">
          {upNext.map((track, idx) => {
            const owner = profiles.find((p) => p.id === track.userId);
            const ownerName = owner?.name ?? track.userId;
            const isMine = track.userId === currentUserId;
            const canDelete = isMine || isAdmin;
            const removeVotes = track.removeVotes ?? [];
            const hasVotedRemove = removeVotes.includes(currentUserId);
            const isBusy = busyId === track.trackId;
            const isPinned = Boolean(track.isPinnedNext);

            const prevTrack = idx > 0 ? upNext[idx - 1] : null;
            const groupKey = track.isAway ? "away" : `round-${track.round ?? 1}`;
            const prevGroupKey = prevTrack
              ? prevTrack.isAway
                ? "away"
                : `round-${prevTrack.round ?? 1}`
              : null;
            const showDivider = groupKey !== prevGroupKey;
            const dividerLabel = track.isAway
              ? "Paused · Away"
              : `Round ${track.round ?? 1}`;

            const rowTooltip = track.isAway
              ? `${ownerName} is Away — song stays saved`
              : isPinned
              ? `Pinned by വാഴ to play next`
              : `Round ${track.round ?? 1} · ${ownerName}'s ${ordinal(
                  track.userSongIndex ?? 1
                )} song`;

            return (
              <li
                key={track.trackId}
                style={{ animationDelay: `${Math.min(idx, 6) * 35}ms` }}
                className="neu-queue-item-in flex min-w-0 shrink-0 flex-col gap-1.5"
              >
                {showDivider && (
                  <div
                    className={`flex items-center gap-2 px-1 ${
                      idx === 0 ? "pt-0" : "pt-1.5"
                    }`}
                  >
                    <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.14em] text-[#8D8A85]">
                      {dividerLabel}
                    </span>
                    <span className="h-px flex-1 bg-[#B8B5AF]/35" />
                  </div>
                )}

                <div
                  title={rowTooltip}
                  className={`flex min-w-0 items-center gap-2 rounded-2xl p-2 transition ${
                    track.isAway
                      ? "neu-in-sm opacity-60"
                      : isPinned
                      ? "neu-r-sm ring-1 ring-[#E8481C]"
                      : isMine
                      ? "neu-r-sm ring-1 ring-[#E8481C]/40"
                      : "neu-r-sm"
                  }`}
                >
                  <div className="flex w-7 shrink-0 flex-col items-center justify-center leading-tight">
                    <span className="text-xs font-extrabold tabular-nums text-[#1A1A1A]">
                      {track.position !== null ? `#${track.position}` : "—"}
                    </span>
                    <span className="text-[9px] font-semibold tabular-nums text-[#8D8A85]">
                      {formatEta(track.etaSec)}
                    </span>
                  </div>

                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={track.thumbnail}
                    alt={track.title}
                    className="h-10 w-[64px] shrink-0 rounded-lg object-cover"
                  />

                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate text-xs font-bold text-[#1A1A1A]">
                      {track.title}
                    </p>
                    <div className="flex items-center gap-1.5 text-[10px] font-medium text-[#5F5C57]">
                      {owner ? (
                        <>
                          <MemberAvatar profile={owner} size="sm" />
                          <span className="truncate">{owner.name}</span>
                        </>
                      ) : (
                        <span className="truncate">{track.userId}</span>
                      )}
                      {isPinned && (
                        <span className="shrink-0 rounded-full bg-[#E8481C] px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.08em] text-white">
                          Next
                        </span>
                      )}
                      {isMine && (
                        <span className="shrink-0 rounded-full bg-[#E8481C]/15 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.08em] text-[#E8481C]">
                          You
                        </span>
                      )}
                      {track.isAway && (
                        <span className="shrink-0 rounded-full bg-[#B8B5AF]/30 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.08em] text-[#5F5C57]">
                          Away
                        </span>
                      )}
                      {canDelete && removeVotes.length > 0 && (
                        <span
                          title={`${removeVotes.length}/${VOTE_REMOVE_THRESHOLD} votes to remove`}
                          className="shrink-0 rounded-full bg-[#E8481C]/12 px-1.5 py-0.5 text-[8px] font-bold tabular-nums text-[#C93A12]"
                        >
                          {removeVotes.length}/{VOTE_REMOVE_THRESHOLD}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {isAdmin && !track.isAway && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePinNext(track.trackId)}
                        aria-label={
                          isPinned
                            ? `Unpin ${track.title}`
                            : `Play ${track.title} next`
                        }
                        title={
                          isPinned
                            ? "Unpin from Play Next"
                            : "വാഴ: Play Next"
                        }
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full disabled:opacity-40 ${
                          isPinned
                            ? "neu-btn-accent"
                            : "neu-btn text-[#5F5C57]"
                        }`}
                      >
                        <Zap className="h-3 w-3" />
                      </button>
                    )}

                    {canDelete ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDelete(track.trackId)}
                        aria-label={`Remove ${track.title}`}
                        title="Remove song"
                        className="neu-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#5F5C57] disabled:opacity-40"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin text-[#E8481C]" />
                        ) : (
                          <Trash2 className="h-3 w-3" />
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || isAway}
                        onClick={() => void handleVoteRemove(track.trackId)}
                        aria-label={`Vote to remove ${track.title} (${removeVotes.length}/${VOTE_REMOVE_THRESHOLD})`}
                        title={
                          isAway
                            ? "Turn off Away to vote"
                            : hasVotedRemove
                            ? `Undo remove vote (${removeVotes.length}/${VOTE_REMOVE_THRESHOLD})`
                            : `Vote to remove (${removeVotes.length}/${VOTE_REMOVE_THRESHOLD})`
                        }
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold tabular-nums transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          hasVotedRemove
                            ? "neu-btn-accent"
                            : "neu-btn text-[#5F5C57]"
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <ThumbsDown className="h-3 w-3" />
                        )}
                        <span>
                          {removeVotes.length}/{VOTE_REMOVE_THRESHOLD}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
