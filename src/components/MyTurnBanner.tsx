"use client";

import { Clock, Disc3, Flame, Moon, Music2 } from "lucide-react";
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
      <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-emerald-200">
        <Disc3 className="h-5 w-5 shrink-0 animate-spin text-emerald-400" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-emerald-100">
            Your song is playing right now!
          </p>
          <p className="truncate text-xs text-emerald-300/80">{myTurn.title}</p>
        </div>
      </div>
    );
  }

  if (myTurn.kind === "up_next") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-100">
        <Flame className="h-5 w-5 shrink-0 text-amber-400" />
        <div>
          <p className="text-sm font-semibold">You&apos;re UP NEXT!</p>
          <p className="text-xs text-amber-200/80">
            Turn #1 · {formatEta(myTurn.etaSec)} away
            {myTurn.queuedCount > 1 ? ` · ${myTurn.queuedCount} queued` : ""}
          </p>
        </div>
      </div>
    );
  }

  if (myTurn.kind === "waiting") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sky-100">
        <Clock className="h-5 w-5 shrink-0 text-sky-400" />
        <div>
          <p className="text-sm font-semibold">
            Your turn is #{myTurn.position} · {formatEta(myTurn.etaSec)} away
          </p>
          <p className="text-xs text-sky-200/80">
            {myTurn.songsAhead} {myTurn.songsAhead === 1 ? "song" : "songs"} before you
            {myTurn.queuedCount > 1 ? ` · ${myTurn.queuedCount} queued` : ""}
          </p>
        </div>
      </div>
    );
  }

  if (myTurn.kind === "away") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-zinc-700 bg-zinc-800/70 px-4 py-3 text-zinc-200">
        <Moon className="h-5 w-5 shrink-0 text-zinc-400" />
        <div>
          <p className="text-sm font-semibold">You&apos;re set to Away</p>
          <p className="text-xs text-zinc-400">
            {myTurn.queuedCount > 0
              ? `Your ${myTurn.queuedCount} queued ${myTurn.queuedCount === 1 ? "song stays" : "songs stay"} saved — turn paused.`
              : "Turns paused while you're away."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-zinc-300">
      <Music2 className="h-5 w-5 shrink-0 text-zinc-400" />
      <div>
        <p className="text-sm font-medium">No song queued</p>
        <p className="text-xs text-zinc-500">
          Paste a YouTube link below to jump straight into the queue!
        </p>
      </div>
    </div>
  );
}

