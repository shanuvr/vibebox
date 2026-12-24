"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  LogOut,
  Pause,
  Play,
  Radio,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AddSongBar } from "@/components/AddSongBar";
import { ProfileLogin } from "@/components/ProfileLogin";
import { RosterStrip } from "@/components/RosterStrip";
import { ToastBanner } from "@/components/ToastBanner";
import { TurnQueuePanel } from "@/components/TurnQueuePanel";
import { YouTubePlayer, type YTStatus } from "@/components/YouTubePlayer";
import {
  ApiError,
  clearSession,
  fetchState,
  fetchTeam,
  getStoredProfile,
  getStoredToken,
  sendAction,
} from "@/lib/apiClient";
import {
  HOST_POLL_INTERVAL_MS,
  MAX_TRACK_DURATION_SEC,
} from "@/lib/constants";
import type { ApiStateSnapshot, PublicProfile } from "@/lib/types";

interface LogEntry {
  id: number;
  time: string;
  message: string;
  tone: "info" | "success" | "error";
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function HostPage() {
  const [hydrated, setHydrated] = useState(false);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [sessionStarted, setSessionStarted] = useState(false);
  const [snapshot, setSnapshot] = useState<ApiStateSnapshot | null>(null);
  const [status, setStatus] = useState<YTStatus>("idle");
  const [progress, setProgress] = useState<{
    trackId: string | null;
    currentTime: number;
    durationSec: number;
  }>({ trackId: null, currentTime: 0, durationSec: 0 });
  const [serverError, setServerError] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const versionRef = useRef<number | null>(null);
  const startedReportedRef = useRef<string | null>(null);
  const finishReportedRef = useRef<string | null>(null);
  const nowPlayingRef = useRef(snapshot?.nowPlaying ?? null);

  useEffect(() => {
    nowPlayingRef.current = snapshot?.nowPlaying ?? null;
  }, [snapshot?.nowPlaying]);

  useEffect(() => {
    const kick = window.setTimeout(() => {
      const token = getStoredToken();
      const savedProfile = getStoredProfile();
      if (token && savedProfile?.isAdmin) {
        setProfile(savedProfile);
      }
      setHydrated(true);
    }, 0);
    return () => window.clearTimeout(kick);
  }, []);

  useEffect(() => {
    if (!profile) return;
    let active = true;
    fetchTeam()
      .then((res) => {
        if (active) setProfiles(res.profiles);
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      active = false;
    };
  }, [profile]);

  const handleLogout = useCallback(() => {
    clearSession();
    setProfile(null);
    setSessionStarted(false);
    setSnapshot(null);
    versionRef.current = null;
    setServerError(null);
  }, []);

  const pushLog = useCallback(
    (message: string, tone: LogEntry["tone"] = "info") => {
      const time = new Date().toLocaleTimeString();
      setLogs((prev) =>
        [{ id: Date.now() + Math.random(), time, message, tone }, ...prev].slice(
          0,
          12
        )
      );
    },
    []
  );

  const loadState = useCallback(
    async (forceFull = false) => {
      try {
        const res = await fetchState({
          since: forceFull ? null : versionRef.current,
          isHost: true,
        });
        setServerError(null);
        if (!res.unchanged) {
          versionRef.current = res.version;
          setSnapshot(res);
        }
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          handleLogout();
          return;
        }
        setServerError(
          err instanceof Error ? err.message : "Failed to sync with server."
        );
      }
    },
    [handleLogout]
  );

  // Poll every 3s — NEVER pauses when tab is hidden!
  useEffect(() => {
    if (!profile) return;
    const kick = window.setTimeout(() => {
      void loadState(true);
    }, 0);
    const interval = window.setInterval(() => {
      void loadState();
    }, HOST_POLL_INTERVAL_MS);
    return () => {
      window.clearTimeout(kick);
      window.clearInterval(interval);
    };
  }, [profile, loadState]);

  const nowPlaying = snapshot?.nowPlaying ?? null;
  const activeTrackId = nowPlaying?.trackId ?? null;
  const currentTime =
    progress.trackId === activeTrackId ? progress.currentTime : 0;
  const durationSec =
    progress.trackId === activeTrackId && progress.durationSec > 0
      ? progress.durationSec
      : nowPlaying?.durationSec ?? 0;

  const handlePlaying = useCallback(
    async (dur: number) => {
      const active = nowPlayingRef.current;
      if (!active) return;
      if (dur > 0) {
        setProgress((prev) => ({
          trackId: active.trackId,
          currentTime: prev.trackId === active.trackId ? prev.currentTime : 0,
          durationSec: dur,
        }));
      }

      if (startedReportedRef.current === active.trackId) return;
      startedReportedRef.current = active.trackId;

      try {
        await sendAction({
          type: "started",
          trackId: active.trackId,
          durationSec: dur > 0 ? dur : undefined,
        });
        pushLog(
          `PLAYING confirmed: "${active.title}" (${formatTime(dur)})`,
          "success"
        );
        void loadState(true);
      } catch (err) {
        startedReportedRef.current = null;
        pushLog(
          `Failed to report started: ${err instanceof Error ? err.message : "error"}`,
          "error"
        );
      }
    },
    [loadState, pushLog]
  );

  const handleEnded = useCallback(async () => {
    const active = nowPlayingRef.current;
    if (!active || finishReportedRef.current === active.trackId) return;
    finishReportedRef.current = active.trackId;

    pushLog(`Ended: "${active.title}" — advancing queue`, "success");
    try {
      await sendAction({ type: "ended", trackId: active.trackId });
      await loadState(true);
    } catch (err) {
      finishReportedRef.current = null;
      pushLog(
        `Failed to advance: ${err instanceof Error ? err.message : "error"}`,
        "error"
      );
    }
  }, [loadState, pushLog]);

  const handleError = useCallback(
    async (code: number, message: string) => {
      const active = nowPlayingRef.current;
      if (!active || finishReportedRef.current === active.trackId) return;
      finishReportedRef.current = active.trackId;

      pushLog(`ERROR ${code}: ${message} — refunding turn`, "error");
      try {
        await sendAction({
          type: "failed",
          trackId: active.trackId,
          errorCode: code,
        });
        await loadState(true);
      } catch (err) {
        finishReportedRef.current = null;
        pushLog(
          `Failed to report error: ${err instanceof Error ? err.message : "error"}`,
          "error"
        );
      }
    },
    [loadState, pushLog]
  );

  const handleStatusChange = useCallback((next: YTStatus) => {
    setStatus(next);
  }, []);

  const handleProgress = useCallback((cur: number, dur: number) => {
    const active = nowPlayingRef.current;
    if (!active) return;
    setProgress({
      trackId: active.trackId,
      currentTime: cur,
      durationSec: dur > 0 ? dur : active.durationSec ?? 0,
    });
  }, []);

  const handleTogglePause = useCallback(async () => {
    const active = nowPlayingRef.current;
    if (!active) return;
    await sendAction({ type: "toggle_pause", trackId: active.trackId });
    void loadState(true);
  }, [loadState]);

  const handleForceSkip = async () => {
    if (!nowPlaying || finishReportedRef.current === nowPlaying.trackId) return;
    finishReportedRef.current = nowPlaying.trackId;
    pushLog(`Force-skipped "${nowPlaying.title}"`);
    await sendAction({ type: "force_skip", trackId: nowPlaying.trackId });
    void loadState(true);
  };

  const handleToggleMute = useCallback(async () => {
    if (!nowPlayingRef.current) return;
    await sendAction({ type: "toggle_mute" });
    void loadState(true);
  }, [loadState]);

  // Keyboard shortcuts on /host: Space = pause/resume, M = mute
  useEffect(() => {
    if (!profile || !sessionStarted) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        void handleTogglePause();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        void handleToggleMute();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [profile, sessionStarted, handleTogglePause, handleToggleMute]);

  const handleVolumeChange = async (volume: number) => {
    if (!nowPlaying) return;
    await sendAction({ type: "set_volume", volume });
    void loadState(true);
  };

  if (!hydrated) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-zinc-500">
        Loading VibeBox Host...
      </main>
    );
  }

  if (!profile) {
    return (
      <ProfileLogin
        requireAdmin
        onAuthenticated={(loggedIn) => {
          setProfile(loggedIn);
          versionRef.current = null;
        }}
      />
    );
  }

  const isPaused = nowPlaying?.playerState === "paused";
  const isMuted = nowPlaying?.isMuted ?? false;
  const volume = nowPlaying?.volume ?? 75;
  const owner = nowPlaying
    ? profiles.find((p) => p.id === nowPlaying.userId)
    : undefined;
  const progressPct =
    durationSec > 0 ? Math.min(100, (currentTime / durationSec) * 100) : 0;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
              VibeBox Host — Soundbar Player
            </h1>
            <p className="text-xs text-zinc-400">
              {profile.avatar} {profile.name} (Admin) · Polling 3s · Max 7:00 ·{" "}
              <kbd className="rounded bg-zinc-800 px-1 py-0.5 text-[10px] text-zinc-300">Space</kbd>{" "}
              pause,{" "}
              <kbd className="rounded bg-zinc-800 px-1 py-0.5 text-[10px] text-zinc-300">M</kbd>{" "}
              mute
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-zinc-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Member View
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:bg-zinc-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      {serverError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {serverError}
        </div>
      )}

      <ToastBanner toast={snapshot?.lastToast ?? null} />

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="flex flex-col gap-4 lg:col-span-2">
          {!sessionStarted ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/60 p-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
                <Play className="ml-0.5 h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-medium text-zinc-100">
                  Start Soundbar Session
                </h2>
                <p className="max-w-sm text-sm text-zinc-400">
                  Click once so your browser unlocks continuous audio playback on
                  this laptop for the whole day.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSessionStarted(true);
                  pushLog("Soundbar session started", "success");
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400"
              >
                <Play className="h-4 w-4" />
                Start Soundbar Session
              </button>
            </div>
          ) : (
            <YouTubePlayer
              videoId={nowPlaying?.videoId ?? null}
              isPaused={isPaused}
              isMuted={isMuted}
              volume={volume}
              maxDurationSec={MAX_TRACK_DURATION_SEC}
              onStatusChange={handleStatusChange}
              onPlaying={handlePlaying}
              onEnded={handleEnded}
              onError={handleError}
              onProgress={handleProgress}
            />
          )}

          <div className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-zinc-100">
                  {nowPlaying ? nowPlaying.title : "Queue idle — add a song"}
                </p>
                <p className="truncate text-xs text-zinc-400">
                  {nowPlaying
                    ? `${owner ? `${owner.avatar} ${owner.name} · ` : ""}${nowPlaying.author}`
                    : "Waiting for next track"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {nowPlaying && (snapshot?.skipThreshold ?? 0) > 0 && (
                  <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-zinc-300">
                    Skip votes: {(nowPlaying.skipVotes ?? []).length}/
                    {snapshot?.skipThreshold}
                  </span>
                )}
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium uppercase tracking-wide ${
                    status === "playing"
                      ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                      : status === "error"
                      ? "bg-red-500/15 text-red-300 ring-1 ring-red-500/30"
                      : status === "buffering"
                      ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30"
                      : "bg-zinc-800 text-zinc-300"
                  }`}
                >
                  {nowPlaying ? status : "idle"}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-[width] duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex justify-between text-xs tabular-nums text-zinc-400">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(durationSec)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!sessionStarted || !nowPlaying}
                  onClick={() => void handleTogglePause()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isPaused ? (
                    <>
                      <Play className="h-3.5 w-3.5" /> Resume
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" /> Pause
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!sessionStarted || !nowPlaying}
                  onClick={() => void handleForceSkip()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <SkipForward className="h-3.5 w-3.5" /> Force Skip
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!sessionStarted || !nowPlaying}
                  onClick={() => void handleToggleMute()}
                  className="rounded-lg border border-zinc-700 bg-zinc-800 p-2 text-zinc-200 transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label={isMuted ? "Unmute" : "Mute"}
                >
                  {isMuted ? (
                    <VolumeX className="h-4 w-4 text-red-400" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => void handleVolumeChange(Number(e.target.value))}
                  disabled={!sessionStarted || !nowPlaying}
                  className="h-1.5 w-28 cursor-pointer accent-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Volume"
                />
                <span className="w-8 text-right text-xs tabular-nums text-zinc-400">
                  {isMuted ? 0 : volume}%
                </span>
              </div>
            </div>
          </div>

          <AddSongBar onAdded={() => void loadState(true)} />
        </section>

        <aside className="flex flex-col gap-4">
          {profiles.length > 0 && (
            <RosterStrip
              profiles={profiles}
              activeUserIds={snapshot?.activeUserIds ?? []}
              awayUsers={snapshot?.awayUsers ?? []}
              queue={snapshot?.queue ?? []}
              nowPlayingUserId={snapshot?.nowPlaying?.userId ?? null}
            />
          )}

          <TurnQueuePanel
            upNext={snapshot?.upNext ?? []}
            profiles={profiles}
            currentUserId={profile.id}
            isAdmin
            onChanged={() => void loadState(true)}
          />

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Host Event Log
            </h2>
            {logs.length === 0 ? (
              <p className="text-xs text-zinc-500">No events yet.</p>
            ) : (
              <ul className="flex max-h-52 flex-col gap-1.5 overflow-y-auto pr-1 font-mono text-[11px]">
                {logs.map((entry) => (
                  <li
                    key={entry.id}
                    className={`rounded-lg px-2 py-1 ${
                      entry.tone === "error"
                        ? "bg-red-500/10 text-red-300"
                        : entry.tone === "success"
                        ? "bg-emerald-500/10 text-emerald-300"
                        : "bg-zinc-800/70 text-zinc-300"
                    }`}
                  >
                    <span className="text-zinc-500">[{entry.time}]</span>{" "}
                    {entry.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
