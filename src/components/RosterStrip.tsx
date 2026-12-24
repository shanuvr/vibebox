"use client";

import { MAX_SONGS_PER_USER } from "@/lib/constants";
import type { PublicProfile, QueuedTrack } from "@/lib/types";

interface RosterStripProps {
  profiles: PublicProfile[];
  activeUserIds: string[];
  awayUsers: string[];
  queue: QueuedTrack[];
  nowPlayingUserId: string | null;
}

export function RosterStrip({
  profiles,
  activeUserIds,
  awayUsers,
  queue,
  nowPlayingUserId,
}: RosterStripProps) {
  const activeSet = new Set(activeUserIds);
  const awaySet = new Set(awayUsers);

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Team ({activeUserIds.length}/{profiles.length} active)
        </h2>
        <span className="text-[11px] text-zinc-500">30m window</span>
      </div>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-8 lg:grid-cols-4">
        {profiles.map((member) => {
          const isOnline = activeSet.has(member.id);
          const isAway = awaySet.has(member.id);
          const isPlaying = nowPlayingUserId === member.id;
          const queuedCount = queue.filter((t) => t.userId === member.id).length;

          return (
            <div
              key={member.id}
              className={`relative flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center ${
                isPlaying
                  ? "border-emerald-500/50 bg-emerald-500/10"
                  : isAway
                  ? "border-zinc-800 bg-zinc-950/40 opacity-60"
                  : "border-zinc-800 bg-zinc-950/60"
              }`}
            >
              <span
                className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ${
                  isAway
                    ? "bg-amber-400"
                    : isOnline
                    ? "bg-emerald-400"
                    : "bg-zinc-700"
                }`}
                title={isAway ? "Away" : isOnline ? "Active" : "Offline"}
              />
              <span className="text-lg">{member.avatar}</span>
              <span className="w-full truncate text-[11px] font-medium text-zinc-200">
                {member.name}
              </span>
              <span className="text-[10px] tabular-nums text-zinc-500">
                {isAway ? "Away" : `${queuedCount}/${MAX_SONGS_PER_USER}`}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
