"use client";

import { useEffect } from "react";
import { Crown, Trophy, X } from "lucide-react";
import { MemberAvatar } from "@/components/MemberAvatar";
import type { DailyStatsDoc, PublicProfile } from "@/lib/types";

interface LeaderboardModalProps {
  profiles: PublicProfile[];
  dailyStats: DailyStatsDoc | undefined;
  currentUserId: string;
  onClose: () => void;
}

export function LeaderboardModal({
  profiles,
  dailyStats,
  currentUserId,
  onClose,
}: LeaderboardModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const byUser = dailyStats?.byUser ?? {};
  const rows = profiles
    .map((p) => {
      const s = byUser[p.id] ?? { queued: 0, played: 0, skipped: 0 };
      return { profile: p, ...s, totalActivity: s.played + s.queued };
    })
    .sort((a, b) => {
      if (b.played !== a.played) return b.played - a.played;
      if (b.queued !== a.queued) return b.queued - a.queued;
      return a.skipped - b.skipped;
    });

  const topPlayed = rows[0]?.played ?? 0;

  return (
    <div
      className="neu-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#1A1A1A]/30 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="DJ Leaderboard"
      onClick={onClose}
    >
      <div
        className="neu-modal-in neu-r-lg flex max-h-[82dvh] w-full max-w-md flex-col gap-3 rounded-[24px] p-4 sm:gap-3.5 sm:rounded-[28px] sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="neu-in-sm flex h-9 w-9 items-center justify-center rounded-full text-[#E8481C]">
              <Trophy className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-[-0.03em] text-[#1A1A1A]">
                DJ Leaderboard
              </h2>
              <p className="text-[10px] font-medium text-[#8D8A85]">
                Today&apos;s soundbar stats
                {dailyStats?.date ? ` · ${dailyStats.date}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="neu-btn flex h-8 w-8 items-center justify-center rounded-full text-[#5F5C57]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_44px_40px_46px] gap-1.5 px-2.5 text-[9px] font-bold uppercase tracking-[0.1em] text-[#8D8A85] sm:grid-cols-[minmax(0,1fr)_52px_52px_52px] sm:gap-2 sm:px-3 sm:tracking-[0.12em]">
          <span>Member</span>
          <span className="text-right">Played</span>
          <span className="text-right">Added</span>
          <span className="text-right">Skipped</span>
        </div>

        <ul className="neu-scroll flex flex-col gap-2 overflow-y-auto pr-0.5">
          {rows.map((row, idx) => {
            const isLeader = idx === 0 && topPlayed > 0;
            const isMe = row.profile.id === currentUserId;
            return (
              <li
                key={row.profile.id}
                className={`grid grid-cols-[minmax(0,1fr)_44px_40px_46px] items-center gap-1.5 rounded-2xl px-2.5 py-2 sm:grid-cols-[minmax(0,1fr)_52px_52px_52px] sm:gap-2 sm:px-3 sm:py-2.5 ${
                  isLeader
                    ? "neu-r-sm ring-1 ring-[#E8481C]/50"
                    : isMe
                    ? "neu-r-sm ring-1 ring-[#16A34A]/35"
                    : "neu-in-sm"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="w-4 shrink-0 text-[11px] font-extrabold tabular-nums text-[#8D8A85]">
                    {idx + 1}
                  </span>
                  <MemberAvatar profile={row.profile} size="sm" />
                  <span className="truncate text-xs font-bold text-[#1A1A1A]">
                    {row.profile.name}
                  </span>
                  {isLeader && (
                    <Crown className="h-3.5 w-3.5 shrink-0 text-[#E8481C]" />
                  )}
                </div>
                <span className="text-right text-xs font-extrabold tabular-nums text-[#1A1A1A]">
                  {row.played}
                </span>
                <span className="text-right text-xs font-semibold tabular-nums text-[#5F5C57]">
                  {row.queued}
                </span>
                <span className="text-right text-xs font-semibold tabular-nums text-[#8D8A85]">
                  {row.skipped}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
