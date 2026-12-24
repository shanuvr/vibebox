"use client";

import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { deleteTrack } from "@/lib/apiClient";
import type { PublicProfile, ScheduledTrack } from "@/lib/types";

interface TurnQueuePanelProps {
  upNext: ScheduledTrack[];
  profiles: PublicProfile[];
  currentUserId: string;
  isAdmin?: boolean;
  onChanged: () => void;
}

function formatEta(etaSec: number | null): string {
  if (etaSec === null) return "Paused";
  if (etaSec < 60) return "< 1m";
  return `~${Math.round(etaSec / 60)}m`;
}

export function TurnQueuePanel({
  upNext,
  profiles,
  currentUserId,
  isAdmin = false,
  onChanged,
}: TurnQueuePanelProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async (trackId: string) => {
    setDeletingId(trackId);
    setError(null);
    try {
      await deleteTrack(trackId);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete track.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Up Next ({upNext.length})
        </h2>
        <span className="text-[11px] text-zinc-500">
          Least-Recently-Played order
        </span>
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {upNext.length === 0 ? (
        <p className="py-4 text-center text-xs text-zinc-500">
          Queue is empty. Paste a YouTube link to play next!
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {upNext.map((track) => {
            const owner = profiles.find((p) => p.id === track.userId);
            const isMine = track.userId === currentUserId;
            const canDelete = isMine || isAdmin;

            return (
              <li
                key={track.trackId}
                className={`flex items-center gap-3 rounded-xl border p-2.5 transition ${
                  track.isAway
                    ? "border-zinc-800/70 bg-zinc-950/40 opacity-60"
                    : isMine
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : "border-zinc-800 bg-zinc-950/60"
                }`}
              >
                <div className="flex w-10 shrink-0 flex-col items-center justify-center leading-tight">
                  <span className="text-xs font-bold tabular-nums text-zinc-200">
                    {track.position !== null ? `#${track.position}` : "—"}
                  </span>
                  <span className="text-[10px] tabular-nums text-zinc-500">
                    {formatEta(track.etaSec)}
                  </span>
                </div>

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={track.thumbnail}
                  alt={track.title}
                  className="h-10 w-16 shrink-0 rounded-lg object-cover ring-1 ring-zinc-800"
                />

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-zinc-100">
                    {track.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                    <span>
                      {owner ? `${owner.avatar} ${owner.name}` : track.userId}
                    </span>
                    {isMine && (
                      <span className="rounded bg-emerald-500/20 px-1 py-0.2 text-[9px] font-semibold uppercase text-emerald-300">
                        You
                      </span>
                    )}
                    {track.isAway && (
                      <span className="rounded bg-zinc-800 px-1 py-0.2 text-[9px] font-semibold uppercase text-zinc-400">
                        Away
                      </span>
                    )}
                  </div>
                </div>

                {canDelete && (
                  <button
                    type="button"
                    disabled={deletingId === track.trackId}
                    onClick={() => void handleDelete(track.trackId)}
                    aria-label={`Remove ${track.title}`}
                    className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-300 disabled:opacity-40"
                  >
                    {deletingId === track.trackId ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
