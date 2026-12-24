"use client";

import { Clock, Flame, Moon, Music2 } from "lucide-react";
import type { MyTurnState } from "@/lib/types";

interface MyTurnBannerProps {
  myTurn: MyTurnState;
}

function formatEta(etaSec: number): string {
  if (etaSec < 60) return "< 1 min";
  const mins = Math.round(etaSec / 60);
  return `~${mins} min`;
}

export function MyTurnBanner({ myTurn }: MyTurnBannerProps) {
  if (myTurn.kind === "playing") {
    return (
      <div className="neu-playing-mine flex items-center gap-3.5 rounded-[28px] px-5 py-3.5">
        <div className="neu-in-sm flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#E8481C] ring-2 ring-[#E8481C]/40">
          <span className="eq-bars" aria-hidden="true">
            <span className="eq-bar" />
            <span className="eq-bar" />
            <span className="eq-bar" />
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold tracking-[-0.02em] text-[#E8481C]">
            Your song is live on the soundbar!
          </p>
          <p className="truncate text-xs font-medium text-[#5F5C57]">{myTurn.title}</p>
        </div>
        <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[#16A34A]" />
      </div>
    );
  }

  if (myTurn.kind === "up_next") {
    return (
      <div className="neu-r-md flex items-center gap-3.5 rounded-[28px] px-5 py-3.5">
        <div className="neu-in-sm flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-2 ring-[#E8481C]/40">
          <Flame className="h-5 w-5 text-[#E8481C]" />
        </div>
        <div>
          <p className="text-sm font-extrabold tracking-[-0.02em] text-[#1A1A1A]">
            You&apos;re UP NEXT!
          </p>
          <p className="text-xs font-medium text-[#5F5C57]">
            Turn #1 · {formatEta(myTurn.etaSec)} away
            {myTurn.queuedCount > 1 ? ` · ${myTurn.queuedCount} queued` : ""}
          </p>
        </div>
      </div>
    );
  }

  if (myTurn.kind === "waiting") {
    return (
      <div className="neu-r-md flex items-center gap-3.5 rounded-[28px] px-5 py-3.5">
        <div className="neu-in-sm flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
          <Clock className="h-5 w-5 text-[#5F5C57]" />
        </div>
        <div>
          <p className="text-sm font-extrabold tracking-[-0.02em] text-[#1A1A1A]">
            Your turn is #{myTurn.position} · {formatEta(myTurn.etaSec)} away
          </p>
          <p className="text-xs font-medium text-[#5F5C57]">
            {myTurn.songsAhead} {myTurn.songsAhead === 1 ? "song" : "songs"} before you
            {myTurn.queuedCount > 1 ? ` · ${myTurn.queuedCount} queued` : ""}
          </p>
        </div>
      </div>
    );
  }

  if (myTurn.kind === "away") {
    return (
      <div className="neu-in-sm flex items-center gap-3.5 rounded-[28px] px-5 py-3.5">
        <div className="neu-r-sm flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
          <Moon className="h-5 w-5 text-[#5F5C57]" />
        </div>
        <div>
          <p className="text-sm font-bold text-[#1A1A1A]">You&apos;re set to Away</p>
          <p className="text-xs text-[#5F5C57]">
            {myTurn.queuedCount > 0
              ? `Your ${myTurn.queuedCount} queued ${myTurn.queuedCount === 1 ? "song stays" : "songs stay"} saved — turn paused.`
              : "Turns paused while you're away."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="neu-r-md flex items-center gap-3.5 rounded-[28px] px-5 py-3.5">
      <div className="neu-in-sm flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
        <Music2 className="h-5 w-5 text-[#8D8A85]" />
      </div>
      <div>
        <p className="text-sm font-bold text-[#1A1A1A]">No song queued</p>
        <p className="text-xs text-[#5F5C57]">
          Tap <strong className="text-[#1A1A1A]">+ Add Song</strong> in Up Next
          (or press <kbd className="font-bold text-[#1A1A1A]">/</kbd>) to queue a track.
        </p>
      </div>
    </div>
  );
}

