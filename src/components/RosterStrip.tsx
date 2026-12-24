"use client";

import { MemberAvatar } from "@/components/MemberAvatar";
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
    <section
      aria-label="Team status"
      className="no-scrollbar flex w-full items-center justify-between gap-1.5 overflow-x-auto px-1.5 py-2 sm:w-auto sm:justify-start sm:gap-2 sm:px-2"
    >
      <span className="hidden shrink-0 pr-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#8D8A85] xl:inline">
        {activeUserIds.length}/{profiles.length} live
      </span>
      <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-start sm:gap-2">
        {profiles.map((member) => {
          const isOnline = activeSet.has(member.id);
          const isAway = awaySet.has(member.id);
          const isPlaying = nowPlayingUserId === member.id;
          const queuedCount = queue.filter((t) => t.userId === member.id).length;

          const tooltip = isPlaying
            ? `${member.name} — Playing now`
            : isAway
            ? `${member.name} — Away`
            : isOnline
            ? `${member.name} — Online (${queuedCount}/${MAX_SONGS_PER_USER})`
            : `${member.name} — Offline (${queuedCount}/${MAX_SONGS_PER_USER})`;

          const ringClass = isPlaying
            ? "ring-2 ring-[#E8481C] shadow-[0_0_0_3px_rgba(232,72,28,0.18)]"
            : isAway
            ? "ring-2 ring-[#E8481C]/45 opacity-60"
            : isOnline
            ? "ring-2 ring-[#16A34A]"
            : "ring-2 ring-[#B8B5AF]/70 opacity-85";

          return (
            <div
              key={member.id}
              title={tooltip}
              aria-label={tooltip}
              className="group relative shrink-0"
            >
              <div
                className={`rounded-full p-0.5 transition duration-150 group-hover:scale-105 ${
                  isPlaying
                    ? "neu-seg-on neu-avatar-pulse scale-105"
                    : "neu-r-sm"
                }`}
              >
                <MemberAvatar
                  profile={member}
                  size="md"
                  className={isPlaying ? "ring-0" : ringClass}
                />
              </div>

              {/* Live equalizer / queue / status badge */}
              {isPlaying ? (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#E8481C] text-white ring-2 ring-[#EBEAE8]"
                >
                  <span className="eq-bars-xs">
                    <span className="eq-bar" />
                    <span className="eq-bar" />
                    <span className="eq-bar" />
                  </span>
                </span>
              ) : queuedCount > 0 && !isAway ? (
                <span className="absolute -right-0.5 -bottom-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1A1A1A] px-1 text-[9px] font-bold tabular-nums text-white ring-2 ring-[#EBEAE8]">
                  {queuedCount}
                </span>
              ) : (
                <span
                  className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-[#EBEAE8] ${
                    isAway
                      ? "bg-[#E8481C]"
                      : isOnline
                      ? "bg-[#16A34A]"
                      : "bg-[#B8B5AF]"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
