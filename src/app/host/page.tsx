"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  LogOut,
  Pause,
  Play,
  Radio,
  SkipForward,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LeaderboardModal } from "@/components/LeaderboardModal";
import { MemberAvatar } from "@/components/MemberAvatar";
import { ProfileLogin } from "@/components/ProfileLogin";
import { RosterStrip } from "@/components/RosterStrip";
import { SongSearchModal } from "@/components/SongSearchModal";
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
  const [logOpen, setLogOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);

  const versionRef = useRef<number | null>(null);
  const startedReportedRef = useRef<string | null>(null);
  const finishReportedRef = useRef<string | null>(null);
  const startQueueBusyRef = useRef(false);
  const lastSeekSyncAtRef = useRef(0);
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
      pushLog(`ERROR ${code}: ${message}`, "error");
      if (!active || finishReportedRef.current === active.trackId) return;
      finishReportedRef.current = active.trackId;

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

  const handleProgress = useCallback(
    (cur: number, dur: number) => {
      const active = nowPlayingRef.current;
      if (!active) return;
      setProgress({
        trackId: active.trackId,
        currentTime: cur,
        durationSec: dur > 0 ? dur : active.durationSec ?? 0,
      });

      // Auto-sync real seeks (scrubbing backward/forward > 3.5s) to all members
      const now = Date.now();
      if (now - lastSeekSyncAtRef.current < 2000) return;

      const expected =
        active.playerState === "playing" && active.startedAt !== null
          ? (active.elapsedBeforePauseSec ?? 0) +
            Math.max(0, (now - active.startedAt) / 1000)
          : active.elapsedBeforePauseSec ?? 0;

      if (Math.abs(cur - expected) > 3.5 && active.startedAt !== null) {
        lastSeekSyncAtRef.current = now;
        const targetPos = Math.max(0, cur);
        // Optimistically update local ref so we don't fire duplicate seek calls
        nowPlayingRef.current = {
          ...active,
          elapsedBeforePauseSec: targetPos,
          startedAt: active.playerState === "playing" ? now : null,
        };
        sendAction({
          type: "seek",
          trackId: active.trackId,
          positionSec: targetPos,
        })
          .then(() => {
            pushLog(`Synced seek to ${formatTime(targetPos)}`, "info");
            void loadState(true);
          })
          .catch(() => {
            // retry if user seeks again
          });
      }
    },
    [loadState, pushLog]
  );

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
    const active = nowPlayingRef.current;
    if (!active || !profile) return;
    const nextMuted = !active.isMuted;

    // Optimistically flip mute immediately so the button feels instant
    setSnapshot((prev) => {
      if (!prev?.nowPlaying || prev.nowPlaying.trackId !== active.trackId) {
        return prev;
      }
      return {
        ...prev,
        nowPlaying: {
          ...prev.nowPlaying,
          isMuted: nextMuted,
          mutedBy: nextMuted ? profile.id : null,
        },
      };
    });

    try {
      await sendAction({ type: "toggle_mute" });
      void loadState(true);
    } catch {
      void loadState(true);
    }
  }, [loadState, profile]);

  // Keyboard shortcuts on /host: Space = pause/resume, M = mute, / = add song
  useEffect(() => {
    if (!profile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (!sessionStarted) return;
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

  const handleToggleFallback = async () => {
    await sendAction({ type: "toggle_fallback" });
    void loadState(true);
  };

  const handleToggleAway = async () => {
    await sendAction({ type: "toggle_away" });
    void loadState(true);
  };

  // Automatically kick off #1 from the waiting queue whenever Host is live & idle
  const waitingCount = snapshot?.queue?.length ?? 0;
  const fallbackOn = Boolean(snapshot?.fallbackEnabled);
  useEffect(() => {
    if (!profile || !sessionStarted || snapshot?.nowPlaying) {
      startQueueBusyRef.current = false;
      return;
    }
    if (waitingCount === 0 && !fallbackOn) return;
    if (startQueueBusyRef.current) return;

    startQueueBusyRef.current = true;
    sendAction({ type: "start_queue" })
      .then(() => loadState(true))
      .catch(() => {
        // retry on next poll
      })
      .finally(() => {
        window.setTimeout(() => {
          startQueueBusyRef.current = false;
        }, 1500);
      });
  }, [profile, sessionStarted, snapshot?.nowPlaying, waitingCount, fallbackOn, loadState]);

  // Live Browser Tab Title Sync
  useEffect(() => {
    const np = snapshot?.nowPlaying;
    if (np && sessionStarted) {
      const prefix = np.playerState === "paused" || status !== "playing" ? "⏸" : "🎵";
      document.title = `${prefix} ${np.title} — പാട്ടുപെട്ടി Host`;
    } else {
      document.title = "പാട്ടുപെട്ടി Host — Office Soundbar";
    }
    return () => {
      document.title = "പാട്ടുപെട്ടി — Office Soundbar";
    };
  }, [snapshot?.nowPlaying, sessionStarted, status]);

  if (!hydrated) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm font-medium text-[#5F5C57]">
        Loading പാട്ടുപെട്ടി Host...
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

  const isHostAway = Boolean(
    profile && (snapshot?.awayUsers ?? []).includes(profile.id)
  );
  const isPaused = nowPlaying?.playerState === "paused";
  const isMuted = nowPlaying?.isMuted ?? false;
  const volume = nowPlaying?.volume ?? 75;
  const owner = nowPlaying
    ? profiles.find((p) => p.id === nowPlaying.userId)
    : undefined;
  const progressPct =
    durationSec > 0 ? Math.min(100, (currentTime / durationSec) * 100) : 0;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[1440px] flex-col gap-3 overflow-x-hidden px-3 py-3 sm:px-5 lg:h-dvh lg:overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex shrink-0 items-center gap-3">
          <div className="h-10 w-10 shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.webp"
              alt="പാട്ടുപെട്ടി"
              className="h-full w-full object-contain mix-blend-multiply"
            />
          </div>
          <div>
            <h1
              className="neu-brand-title text-xl leading-tight font-extrabold"
              style={{ fontFamily: "var(--font-malayalam), var(--font-sans)" }}
            >
              പാട്ടു<span className="text-[#E8481C]">പെട്ടി</span>
            </h1>
            <p className="mt-0.5 text-[10px] font-medium text-[#5F5C57]">
              {profile.name} (Host) ·{" "}
              <kbd className="neu-r-sm rounded px-1 py-0.5 text-[9px] font-bold text-[#1A1A1A]">
                Space
              </kbd>{" "}
              pause,{" "}
              <kbd className="neu-r-sm rounded px-1 py-0.5 text-[9px] font-bold text-[#1A1A1A]">
                M
              </kbd>{" "}
              mute
            </p>
          </div>
        </div>

        {profiles.length > 0 && (
          <div className="order-3 w-full lg:order-2 lg:w-auto lg:min-w-0">
            <RosterStrip
              profiles={profiles}
              activeUserIds={snapshot?.activeUserIds ?? []}
              awayUsers={snapshot?.awayUsers ?? []}
              queue={snapshot?.queue ?? []}
              nowPlayingUserId={
                sessionStarted && status === "playing"
                  ? snapshot?.nowPlaying?.userId ?? null
                  : null
              }
            />
          </div>
        )}

        <div className="order-2 flex shrink-0 items-center gap-2 lg:order-3">
          <div className="neu-r-sm hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-[#5F5C57] sm:flex">
            <span
              className={`h-2 w-2 rounded-full ${
                sessionStarted ? "bg-[#16A34A]" : "bg-[#B8B5AF]"
              }`}
            />
            <span>{sessionStarted ? "Live" : "Standby"}</span>
          </div>

          {isHostAway && (
            <button
              type="button"
              onClick={() => void handleToggleAway()}
              className="neu-btn-accent inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold"
              title="Your songs are paused while Away — click to come back"
            >
              I&apos;m Back
            </button>
          )}

          <button
            type="button"
            onClick={() => setLeaderboardOpen(true)}
            aria-label="DJ Leaderboard"
            title="Today's DJ Leaderboard"
            className="neu-btn flex h-8 w-8 items-center justify-center rounded-full text-[#5F5C57]"
          >
            <Trophy className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="neu-btn inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-[#5F5C57]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      {serverError && (
        <div className="neu-in-sm shrink-0 rounded-2xl px-4 py-2 text-xs font-semibold text-[#C93A12]">
          {serverError}
        </div>
      )}

      <ToastBanner toast={snapshot?.lastToast ?? null} />

      <div className="grid min-w-0 flex-1 grid-cols-1 gap-3.5 sm:gap-4 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="flex min-w-0 flex-col gap-3 lg:min-h-0">
          {!sessionStarted ? (
            <div className="neu-r-lg flex min-h-[240px] flex-1 flex-col items-center justify-center gap-4 rounded-[28px] p-6 text-center lg:min-h-0">
              <div className="neu-in-md flex h-14 w-14 items-center justify-center rounded-full text-[#E8481C]">
                <Play className="ml-0.5 h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-extrabold tracking-[-0.03em] text-[#1A1A1A]">
                  Start Soundbar Session
                </h2>
                <p className="max-w-sm text-xs font-medium text-[#5F5C57]">
                  Click once so your browser unlocks continuous audio playback on
                  this laptop for the whole day.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSessionStarted(true);
                  pushLog("Soundbar session started", "success");
                  void sendAction({ type: "start_queue" }).then(() =>
                    loadState(true)
                  );
                }}
                className="neu-btn-accent inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold"
              >
                <Play className="h-4 w-4" />
                Start Soundbar Session
              </button>
            </div>
          ) : (
            <div className="neu-in-md min-h-[240px] flex-1 overflow-hidden rounded-[28px] p-2 lg:min-h-0">
              <YouTubePlayer
                videoId={nowPlaying?.videoId ?? null}
                isPaused={isPaused}
                isMuted={isMuted}
                volume={volume}
                maxDurationSec={MAX_TRACK_DURATION_SEC}
                fill
                onStatusChange={handleStatusChange}
                onPlaying={handlePlaying}
                onEnded={handleEnded}
                onError={handleError}
                onProgress={handleProgress}
              />
            </div>
          )}

          <div className="neu-r-md flex shrink-0 flex-col gap-2.5 rounded-[24px] px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold tracking-[-0.02em] text-[#1A1A1A]">
                  {sessionStarted && nowPlaying
                    ? nowPlaying.title
                    : "Queue idle — add a song"}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] font-medium text-[#5F5C57]">
                  {sessionStarted && nowPlaying ? (
                    <>
                      {owner && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EBEAE8] py-0.5 pl-0.5 pr-2 text-[10px] font-bold text-[#1A1A1A] ring-1 ring-[#B8B5AF]/50">
                          <MemberAvatar profile={owner} size="sm" />
                          <span>{owner.name}</span>
                        </span>
                      )}
                      <span className="truncate">{nowPlaying.author}</span>
                    </>
                  ) : (
                    <span>
                      {nowPlaying
                        ? "Session on standby — click Start to resume"
                        : "Waiting for next track"}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {sessionStarted &&
                  nowPlaying &&
                  (snapshot?.skipThreshold ?? 0) > 0 && (
                    <span className="neu-in-sm rounded-full px-2.5 py-0.5 text-[10px] font-bold tabular-nums text-[#5F5C57]">
                      Skip: {(nowPlaying.skipVotes ?? []).length}/
                      {snapshot?.skipThreshold}
                    </span>
                  )}
                <span
                  className={`neu-r-sm inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] ${
                    sessionStarted && status === "playing"
                      ? "text-[#16A34A]"
                      : sessionStarted && status === "error"
                      ? "text-[#C93A12]"
                      : sessionStarted && status === "buffering"
                      ? "text-[#E8481C]"
                      : "text-[#5F5C57]"
                  }`}
                >
                  {sessionStarted && status === "playing" && nowPlaying ? (
                    <span className="eq-bars-xs" aria-hidden="true">
                      <span className="eq-bar" />
                      <span className="eq-bar" />
                      <span className="eq-bar" />
                    </span>
                  ) : (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        sessionStarted && status === "error"
                          ? "bg-[#C93A12]"
                          : sessionStarted && status === "buffering"
                          ? "bg-[#E8481C]"
                          : "bg-[#B8B5AF]"
                      }`}
                    />
                  )}
                  {sessionStarted && nowPlaying ? status : "idle"}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="neu-in-sm h-1.5 w-full overflow-hidden rounded-full">
                <div
                  className="h-full rounded-full bg-[#E8481C] transition-[width] duration-300"
                  style={{ width: `${sessionStarted ? progressPct : 0}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-semibold tabular-nums text-[#8D8A85]">
                <span>{formatTime(sessionStarted ? currentTime : 0)}</span>
                <span>{formatTime(sessionStarted ? durationSec : 0)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!sessionStarted || !nowPlaying}
                  onClick={() => void handleTogglePause()}
                  className="neu-btn-accent inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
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
                  className="neu-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <SkipForward className="h-3.5 w-3.5" /> Force Skip
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleFallback()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                    snapshot?.fallbackEnabled
                      ? "neu-in-sm text-[#16A34A]"
                      : "neu-btn text-[#5F5C57]"
                  }`}
                  title="Auto-play chill lofi radio when queue is empty"
                >
                  <Radio className="h-3 w-3" />
                  <span className="hidden sm:inline">Never Silent</span>
                </button>
              </div>

              <div className="flex flex-col items-end gap-0.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!sessionStarted || !nowPlaying}
                    onClick={() => void handleToggleMute()}
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition-all duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${
                      isMuted
                        ? "neu-in-sm text-[#C93A12] hover:opacity-90"
                        : "neu-btn text-[#1A1A1A]"
                    }`}
                    aria-label={isMuted ? "Unmute" : "Mute"}
                  >
                    {isMuted ? (
                      <VolumeX className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => void handleVolumeChange(Number(e.target.value))}
                    disabled={!sessionStarted || !nowPlaying}
                    className="neu-range w-24 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 sm:w-28"
                    aria-label="Volume"
                  />
                  <span className="w-8 text-right text-[11px] font-extrabold tabular-nums text-[#1A1A1A]">
                    {isMuted ? 0 : volume}%
                  </span>
                </div>
                <span
                  aria-hidden={!isMuted}
                  className={`h-3.5 pr-1 text-[10px] leading-none font-bold text-[#C93A12] transition-opacity duration-150 ${
                    isMuted && nowPlaying?.mutedBy
                      ? "opacity-100"
                      : "pointer-events-none opacity-0"
                  }`}
                >
                  {nowPlaying?.mutedBy === profile.id
                    ? "Muted by You"
                    : nowPlaying?.mutedBy
                    ? `Muted by ${
                        profiles.find((p) => p.id === nowPlaying.mutedBy)
                          ?.name ?? "someone"
                      }`
                    : "\u00A0"}
                </span>
              </div>
            </div>
          </div>
        </section>

        <aside className="flex min-w-0 flex-col gap-3 lg:min-h-0">
          <div className="flex-1 lg:min-h-0">
            <TurnQueuePanel
              upNext={snapshot?.upNext ?? []}
              profiles={profiles}
              currentUserId={profile.id}
              isAdmin
              onAddClick={() => setSearchOpen(true)}
              onChanged={() => void loadState(true)}
            />
          </div>

          <div className="neu-r-sm shrink-0 rounded-[20px] px-4 py-2">
            <button
              type="button"
              onClick={() => setLogOpen((prev) => !prev)}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.14em] text-[#5F5C57]">
                  Event Log ({logs.length})
                </span>
                {logs.length > 0 && !logOpen && (
                  <span className="truncate font-mono text-[10px] text-[#8D8A85]">
                    {logs[0].message}
                  </span>
                )}
              </div>
              {logOpen ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#5F5C57]" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#5F5C57]" />
              )}
            </button>

            {logOpen && (
              <div className="mt-2">
                {logs.length === 0 ? (
                  <p className="text-[11px] font-medium text-[#8D8A85]">
                    No events yet.
                  </p>
                ) : (
                  <ul className="neu-in-sm neu-scroll flex max-h-36 flex-col gap-1 overflow-y-auto rounded-2xl p-2 font-mono text-[10px]">
                    {logs.map((entry) => (
                      <li
                        key={entry.id}
                        className={`rounded-lg px-2 py-0.5 ${
                          entry.tone === "error"
                            ? "text-[#C93A12]"
                            : entry.tone === "success"
                            ? "text-[#16A34A]"
                            : "text-[#5F5C57]"
                        }`}
                      >
                        <span className="text-[#8D8A85]">[{entry.time}]</span>{" "}
                        {entry.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {searchOpen && (
        <SongSearchModal
          nowPlayingVideoId={nowPlaying?.videoId ?? null}
          nowPlayingLive={sessionStarted}
          queuedVideoIds={(snapshot?.queue ?? []).map((t) => t.videoId)}
          userQueuedCount={
            (snapshot?.queue ?? []).filter((t) => t.userId === profile.id).length
          }
          onClose={() => setSearchOpen(false)}
          onAdded={() => void loadState(true)}
        />
      )}

      {leaderboardOpen && (
        <LeaderboardModal
          profiles={profiles}
          dailyStats={snapshot?.dailyStats}
          currentUserId={profile.id}
          onClose={() => setLeaderboardOpen(false)}
        />
      )}
    </main>
  );
}
