"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LogOut, Radio, WifiOff } from "lucide-react";
import { AddSongBar } from "@/components/AddSongBar";
import { MyTurnBanner } from "@/components/MyTurnBanner";
import { NowPlayingCard } from "@/components/NowPlayingCard";
import { ProfileLogin } from "@/components/ProfileLogin";
import { RosterStrip } from "@/components/RosterStrip";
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
  const [hydrated, setHydrated] = useState(false);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [snapshot, setSnapshot] = useState<ApiStateSnapshot | null>(null);
  const [hostOnline, setHostOnline] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const versionRef = useRef<number | null>(null);

  useEffect(() => {
    const kick = window.setTimeout(() => {
      const token = getStoredToken();
      const savedProfile = getStoredProfile();
      if (token && savedProfile) {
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

  if (!hydrated) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-zinc-500">
        Loading VibeBox...
      </main>
    );
  }

  if (!profile) {
    return (
      <ProfileLogin
        onAuthenticated={(loggedIn) => {
          setProfile(loggedIn);
          versionRef.current = null;
        }}
      />
    );
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-5 px-4 py-6">
      <header className="flex items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
              VibeBox
            </h1>
            <p className="text-xs text-zinc-400">
              Signed in as {profile.avatar} {profile.name}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {profile.isAdmin && (
            <Link
              href="/host"
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-zinc-800"
            >
              Host Player
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:bg-zinc-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Switch
          </button>
        </div>
      </header>

      {snapshot && !hostOnline && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            <strong>Soundbar offline</strong> — songs you add stay queued and
            will start when the Admin opens <code>/host</code>.
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      <ToastBanner toast={snapshot?.lastToast ?? null} />

      {snapshot && <MyTurnBanner myTurn={snapshot.myTurn} />}

      <NowPlayingCard
        track={snapshot?.nowPlaying ?? null}
        profiles={profiles}
        clockOffsetMs={clockOffsetMs}
        hostOnline={hostOnline}
        currentUserId={profile.id}
        isAway={(snapshot?.awayUsers ?? []).includes(profile.id)}
        skipThreshold={snapshot?.skipThreshold ?? 0}
        busyAction={busyAction}
        onVoteSkip={() => void handleVoteSkip()}
        onPullMySong={() => void handlePullMySong()}
        onToggleAway={() => void handleToggleAway()}
      />

      <AddSongBar onAdded={() => void loadState(true)} />

      <TurnQueuePanel
        upNext={snapshot?.upNext ?? []}
        profiles={profiles}
        currentUserId={profile.id}
        isAdmin={Boolean(profile.isAdmin)}
        onChanged={() => void loadState(true)}
      />

      {profiles.length > 0 && (
        <RosterStrip
          profiles={profiles}
          activeUserIds={snapshot?.activeUserIds ?? []}
          awayUsers={snapshot?.awayUsers ?? []}
          queue={snapshot?.queue ?? []}
          nowPlayingUserId={snapshot?.nowPlaying?.userId ?? null}
        />
      )}
    </main>
  );
}
