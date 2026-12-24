"use client";

import { useEffect, useState } from "react";
import { Delete, Loader2, Lock, Radio, ShieldCheck } from "lucide-react";
import {
  ApiError,
  fetchTeam,
  loginWithPin,
  saveSession,
} from "@/lib/apiClient";
import type { PublicProfile } from "@/lib/types";

interface ProfileLoginProps {
  requireAdmin?: boolean;
  onAuthenticated: (profile: PublicProfile, token: string) => void;
}

export function ProfileLogin({
  requireAdmin = false,
  onAuthenticated,
}: ProfileLoginProps) {
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(true);
  const [selected, setSelected] = useState<PublicProfile | null>(null);
  const [pin, setPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockoutSec, setLockoutSec] = useState(0);

  useEffect(() => {
    let active = true;
    fetchTeam()
      .then((res) => {
        if (!active) return;
        const list = requireAdmin
          ? res.profiles.filter((p) => p.isAdmin)
          : res.profiles;
        setProfiles(list);
        if (requireAdmin && list.length === 1) {
          setSelected(list[0]);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load team.");
      })
      .finally(() => {
        if (active) setLoadingTeam(false);
      });

    return () => {
      active = false;
    };
  }, [requireAdmin]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSec]);

  const submitPin = async (profile: PublicProfile, candidatePin: string) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await loginWithPin({ userId: profile.id, pin: candidatePin });
      saveSession(res.token, res.profile);
      onAuthenticated(res.profile, res.token);
    } catch (err) {
      setPin("");
      if (err instanceof ApiError && err.status === 429 && err.retryAfterSec) {
        setLockoutSec(err.retryAfterSec);
      }
      setError(err instanceof Error ? err.message : "Wrong PIN.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (!selected || submitting || lockoutSec > 0) return;
    if (pin.length >= 4) return;
    const next = `${pin}${digit}`;
    setPin(next);
    setError(null);
    if (next.length === 4) {
      void submitPin(selected, next);
    }
  };

  const handleBackspace = () => {
    if (submitting) return;
    setPin((prev) => prev.slice(0, -1));
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center gap-6 px-4 py-8">
      <div className="flex flex-col items-center gap-2 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
          {requireAdmin ? (
            <ShieldCheck className="h-6 w-6" />
          ) : (
            <Radio className="h-6 w-6" />
          )}
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
          {requireAdmin ? "VibeBox Host Login" : "VibeBox"}
        </h1>
        <p className="text-xs text-zinc-400">
          {requireAdmin
            ? "Sign in with the Admin soundbar profile."
            : "Tap your name and enter your 4-digit PIN."}
        </p>
      </div>

      {loadingTeam ? (
        <div className="flex items-center gap-2 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading team...
        </div>
      ) : !selected ? (
        <div className="grid w-full grid-cols-2 gap-3">
          {profiles.map((profile) => (
            <button
              key={profile.id}
              type="button"
              onClick={() => {
                setSelected(profile);
                setPin("");
                setError(null);
                setLockoutSec(0);
              }}
              className="flex flex-col items-center gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 transition hover:border-zinc-600 hover:bg-zinc-800/80"
            >
              <span
                className="flex h-12 w-12 items-center justify-center rounded-full text-2xl ring-2"
                style={{
                  backgroundColor: `${profile.color}22`,
                  borderColor: profile.color,
                }}
              >
                {profile.avatar}
              </span>
              <span className="flex items-center gap-1.5 text-sm font-medium text-zinc-100">
                {profile.name}
                {profile.isAdmin && (
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                    Admin
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="flex w-full flex-col items-center gap-5 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6">
          <div className="flex flex-col items-center gap-2">
            <span
              className="flex h-14 w-14 items-center justify-center rounded-full text-3xl ring-2"
              style={{
                backgroundColor: `${selected.color}22`,
                borderColor: selected.color,
              }}
            >
              {selected.avatar}
            </span>
            <p className="text-base font-semibold text-zinc-100">
              {selected.name}
            </p>
            {!requireAdmin && (
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setPin("");
                  setError(null);
                  setLockoutSec(0);
                }}
                className="text-xs text-zinc-400 underline underline-offset-2 hover:text-zinc-200"
              >
                Switch profile
              </button>
            )}
          </div>

          {/* PIN Dots */}
          <div className="flex items-center gap-3">
            {[0, 1, 2, 3].map((idx) => (
              <span
                key={idx}
                className={`h-3.5 w-3.5 rounded-full border transition ${
                  idx < pin.length
                    ? "border-emerald-400 bg-emerald-400"
                    : "border-zinc-600 bg-zinc-950"
                }`}
              />
            ))}
          </div>

          {lockoutSec > 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              Locked for {lockoutSec}s due to wrong PINs.
            </div>
          ) : error ? (
            <p className="text-center text-xs text-red-400">{error}</p>
          ) : (
            <p className="text-xs text-zinc-500">Enter your 4-digit PIN</p>
          )}

          {/* Numeric Keypad */}
          <div className="grid w-full max-w-[240px] grid-cols-3 gap-2.5">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={submitting || lockoutSec > 0}
                onClick={() => handleDigit(digit)}
                className="h-12 rounded-xl border border-zinc-800 bg-zinc-950 text-lg font-semibold text-zinc-100 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {digit}
              </button>
            ))}
            <div />
            <button
              type="button"
              disabled={submitting || lockoutSec > 0}
              onClick={() => handleDigit("0")}
              className="h-12 rounded-xl border border-zinc-800 bg-zinc-950 text-lg font-semibold text-zinc-100 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              0
            </button>
            <button
              type="button"
              disabled={submitting || pin.length === 0}
              onClick={handleBackspace}
              aria-label="Backspace"
              className="flex h-12 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Delete className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

