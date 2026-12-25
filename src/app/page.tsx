"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Trophy, WifiOff } from "lucide-react";
import { LeaderboardModal } from "@/components/LeaderboardModal";
import { MyTurnBanner } from "@/components/MyTurnBanner";
import { NowPlayingCard } from "@/components/NowPlayingCard";
import { ProfileLogin } from "@/components/ProfileLogin";
import { RosterStrip } from "@/components/RosterStrip";
import { SongSearchModal } from "@/components/SongSearchModal";
import { ToastBanner } from "@/components/ToastBanner";
import { TurnQueuePanel } from "@/components/TurnQueuePanel";
import {
  ApiError,
  clearSession,
  fetchState,
  fetchTeam,
  getStoredProfile,
  getStoredToken,
  sendAction,
} from "@/lib/apiClient";
import { MEMBER_POLL_INTERVAL_MS } from "@/lib/constants";
import type { ApiStateSnapshot, PublicProfile } from "@/lib/types";

export default function HomePage() {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [snapshot, setSnapshot] = useState<ApiStateSnapshot | null>(null);
  const [hostOnline, setHostOnline] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [busyAction, setBusyAction] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const versionRef = useRef<number | null>(null);

  useEffect(() => {
    const kick = window.setTimeout(() => {
      const token = getStoredToken();
      const savedProfile = getStoredProfile();
      if (token && savedProfile) {
        if (savedProfile.isAdmin) {
          router.replace("/host");
          return;
        }
        setProfile(savedProfile);
      }
      setHydrated(true);
    }, 0);
    return () => window.clearTimeout(kick);
  }, [router]);

  useEffect(() => {
    if (!profile) return;
    let active = true;
    fetchTeam()
      .then((res) => {
        if (active) setProfiles(res.profiles);
      })
      .catch(() => {
        // Non-fatal; names fall back gracefully
      });
    return () => {
      active = false;
    };
  }, [profile]);

  const handleLogout = useCallback(() => {
    clearSession();
    setProfile(null);
    setSnapshot(null);
    versionRef.current = null;
    setError(null);
  }, []);

  const loadState = useCallback(
    async (forceFull = false) => {
      try {
        const res = await fetchState({
          since: forceFull ? null : versionRef.current,
          isHost: false,
        });
        setClockOffsetMs(res.serverTime - Date.now());
        setHostOnline(res.hostOnline);
        setError(null);
        if (!res.unchanged) {
          versionRef.current = res.version;
          setSnapshot(res);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleLogout();
          return;
        }
        setError(
          err instanceof Error ? err.message : "Could not reach VibeBox server."
        );
      }
    },
    [handleLogout]
  );

  // Poll every 10s (pauses when hidden; immediate refresh on focus & after actions)
  useEffect(() => {
    if (!profile) return;
    let intervalId: number | null = null;

    const startPolling = () => {
      if (intervalId !== null) return;
      intervalId = window.setInterval(() => {
        if (!document.hidden) {
          void loadState();
        }
      }, MEMBER_POLL_INTERVAL_MS);
    };

    const stopPolling = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        void loadState();
        startPolling();
      }
    };

    const kick = window.setTimeout(() => {
      void loadState(true);
      if (!document.hidden) {
        startPolling();
      }
    }, 0);

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleVisibilityChange);

    return () => {
      window.clearTimeout(kick);
      stopPolling();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleVisibilityChange);
    };
  }, [profile, loadState]);

  // Live Browser Tab Title Sync
  useEffect(() => {
    const np = snapshot?.nowPlaying;
    if (np && hostOnline) {
      const prefix = np.playerState === "paused" ? "⏸" : "🎵";
      document.title = `${prefix} ${np.title} — പാട്ടുപെട്ടി`;
    } else {
      document.title = "പാട്ടുപെട്ടി — Office Soundbar";
    }
    return () => {
      document.title = "പാട്ടുപെട്ടി — Office Soundbar";
    };
  }, [snapshot?.nowPlaying, hostOnline]);

  // Press "/" anywhere outside an input to open Song Search
  useEffect(() => {
    if (!profile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      setSearchOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [profile]);

  const handleVoteSkip = async () => {
    const active = snapshot?.nowPlaying;
    if (!active) return;
    setBusyAction(true);
    setError(null);
    try {
      await sendAction({ type: "vote_skip", trackId: active.trackId });
      await loadState(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not vote to skip.");
    } finally {
      setBusyAction(false);
    }
  };

  const handlePullMySong = async () => {
    const active = snapshot?.nowPlaying;
    if (!active) return;
    setBusyAction(true);
    setError(null);
    try {
      await sendAction({ type: "pull_my_song", trackId: active.trackId });
      await loadState(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pull song.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleAway = async () => {
    setBusyAction(true);
    setError(null);
    try {
      await sendAction({ type: "toggle_away" });
      await loadState(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleNudgeVolume = async (delta: 1 | -1) => {
    const active = snapshot?.nowPlaying;
    if (!active || !profile) return;
    setError(null);

    // Optimistic update so rapid + / − clicks feel instant
    setSnapshot((prev) => {
      if (!prev?.nowPlaying || prev.nowPlaying.trackId !== active.trackId) {
        return prev;
      }
      const curVol =
        typeof prev.nowPlaying.volume === "number"
          ? prev.nowPlaying.volume
          : 75;
      const curNudge = prev.nowPlaying.volumeNudges?.[profile.id] ?? 0;
      const nextNudge = curNudge + delta;
      if (nextNudge > 10 || nextNudge < -10) return prev;
      const nextVol = Math.max(10, Math.min(100, curVol + delta));
      const nextNudges = { ...(prev.nowPlaying.volumeNudges ?? {}) };
      if (nextNudge === 0) delete nextNudges[profile.id];
      else nextNudges[profile.id] = nextNudge;

      return {
        ...prev,
        nowPlaying: {
          ...prev.nowPlaying,
          volume: nextVol,
          isMuted: delta > 0 ? false : prev.nowPlaying.isMuted,
          volumeNudges: nextNudges,
        },
      };
    });

    try {
      await sendAction({
        type: "nudge_volume",
        trackId: active.trackId,
        delta,
      });
      await loadState(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not adjust volume."
      );
      void loadState(true);
    }
  };

  const handleToggleMute = async () => {
    const active = snapshot?.nowPlaying;
    if (!active || !profile) return;
    setError(null);

    setSnapshot((prev) => {
      if (!prev?.nowPlaying || prev.nowPlaying.trackId !== active.trackId) {
        return prev;
      }
      const nextMuted = !prev.nowPlaying.isMuted;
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
      await loadState(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not toggle mute."
      );
      void loadState(true);
    }
  };

  if (!hydrated) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm font-medium text-[#5F5C57]">
        Loading പാട്ടുപെട്ടി...
      </main>
    );
  }

  if (!profile) {
    return (
      <ProfileLogin
        onAuthenticated={(loggedIn) => {
          if (loggedIn.isAdmin) {
            router.replace("/host");
            return;
          }
          setProfile(loggedIn);
          versionRef.current = null;
        }}
      />
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[1360px] flex-col gap-3 overflow-x-hidden px-3 py-3 sm:px-5 lg:h-dvh lg:overflow-hidden">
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
              Signed in as {profile.name}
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
                hostOnline && snapshot?.nowPlaying?.playerState === "playing"
                  ? snapshot.nowPlaying.userId
                  : null
              }
            />
          </div>
        )}

        <div className="order-2 flex shrink-0 items-center gap-2 lg:order-3">
          <div className="neu-r-sm hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-[#5F5C57] sm:flex">
            <span
              className={`h-2 w-2 rounded-full ${
                hostOnline ? "bg-[#16A34A]" : "bg-[#B8B5AF]"
              }`}
            />
            <span>{hostOnline ? "Online" : "Offline"}</span>
          </div>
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
            aria-label="Switch profile"
            title="Switch profile"
            className="neu-btn inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-[#5F5C57]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Switch
          </button>
        </div>
      </header>

      {snapshot && !hostOnline && (
        <div className="neu-in-sm flex shrink-0 items-center gap-2.5 rounded-2xl px-4 py-2 text-xs font-medium text-[#5F5C57]">
          <WifiOff className="h-4 w-4 shrink-0 text-[#E8481C]" />
          <span>
            <strong className="text-[#1A1A1A]">Soundbar offline</strong> — songs
            you add stay queued and will start when വാഴ opens{" "}
            <code className="font-bold text-[#1A1A1A]">/host</code>.
          </span>
        </div>
      )}

      {error && (
        <div className="neu-in-sm shrink-0 rounded-2xl px-4 py-2 text-xs font-semibold text-[#C93A12]">
          {error}
        </div>
      )}

      <ToastBanner toast={snapshot?.lastToast ?? null} />

      <div className="grid min-w-0 flex-1 grid-cols-1 gap-3.5 sm:gap-4 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="flex min-w-0 flex-col justify-center gap-3 sm:gap-3.5 lg:min-h-0">
          {snapshot && <MyTurnBanner myTurn={snapshot.myTurn} />}

          <NowPlayingCard
            track={snapshot?.nowPlaying ?? null}
            profiles={profiles}
            clockOffsetMs={clockOffsetMs}
            hostOnline={hostOnline}
            currentUserId={profile.id}
            isAway={(snapshot?.awayUsers ?? []).includes(profile.id)}
            skipThreshold={snapshot?.skipThreshold ?? 3}
            busyAction={busyAction}
            onVoteSkip={() => void handleVoteSkip()}
            onPullMySong={() => void handlePullMySong()}
            onToggleAway={() => void handleToggleAway()}
            onNudgeVolume={(delta) => void handleNudgeVolume(delta)}
            onToggleMute={() => void handleToggleMute()}
          />
        </section>

        <section className="min-w-0 lg:min-h-0">
          <TurnQueuePanel
            upNext={snapshot?.upNext ?? []}
            profiles={profiles}
            currentUserId={profile.id}
            isAway={(snapshot?.awayUsers ?? []).includes(profile.id)}
            onAddClick={() => setSearchOpen(true)}
            onChanged={() => void loadState(true)}
          />
        </section>
      </div>

      {searchOpen && (
        <SongSearchModal
          nowPlayingVideoId={snapshot?.nowPlaying?.videoId ?? null}
          nowPlayingLive={hostOnline}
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
