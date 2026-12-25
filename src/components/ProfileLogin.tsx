"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Delete, Loader2, Lock } from "lucide-react";
import { MemberAvatar } from "@/components/MemberAvatar";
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
    <main className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col items-center justify-center gap-6 px-4 py-5 lg:h-dvh lg:flex-row lg:gap-16 lg:overflow-hidden lg:px-8">
      <div className="flex shrink-0 flex-col items-center gap-2.5 text-center lg:items-start lg:text-left">
        <div className="h-16 w-16 lg:h-20 lg:w-20">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.webp"
            alt="പാട്ടുപെട്ടി"
            className="h-full w-full object-contain mix-blend-multiply"
          />
        </div>
        <div className="flex flex-col items-center gap-2 lg:items-start">
          <h1
            className="neu-brand-title text-3xl font-extrabold leading-snug lg:text-5xl"
            style={{ fontFamily: "var(--font-malayalam), var(--font-sans)" }}
          >
            {requireAdmin ? (
              <>
                പാട്ടുപെട്ടി{" "}
                <span className="text-[#E8481C]">വാഴ</span>
              </>
            ) : (
              <>
                പാട്ടു<span className="text-[#E8481C]">പെട്ടി</span>
              </>
            )}
          </h1>
          <span
            aria-hidden="true"
            className="neu-brand-accent h-1.5 w-16 rounded-full lg:w-20"
          />
        </div>
        {requireAdmin && (
          <p className="max-w-xs text-xs font-medium text-[#5F5C57] lg:text-sm">
            Sign in with the വാഴ soundbar profile.
          </p>
        )}
      </div>

      <div className="flex w-full max-w-lg items-center justify-center">

      {loadingTeam ? (
        <div className="flex items-center gap-2 text-sm font-medium text-[#5F5C57]">
          <Loader2 className="h-4 w-4 animate-spin text-[#E8481C]" />
          Loading team...
        </div>
      ) : !selected ? (
        <div className="neu-r-lg grid w-full grid-cols-2 gap-2.5 rounded-[28px] p-3.5 sm:grid-cols-3 sm:gap-3.5 sm:rounded-[36px] sm:p-5">
          {profiles.map((profile) => {
            const isAdminCard = Boolean(profile.isAdmin);
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => {
                  setSelected(profile);
                  setPin("");
                  setError(null);
                  setLockoutSec(0);
                }}
                className={`neu-card-btn group flex items-center gap-3 rounded-3xl p-3.5 ${
                  isAdminCard
                    ? "col-span-2 flex-row justify-center sm:col-span-3"
                    : "flex-col gap-2"
                }`}
              >
                <div
                  className="shrink-0 rounded-full p-0.5 transition-transform duration-150 group-hover:scale-105 group-active:scale-95"
                  style={{ border: `2.5px solid ${profile.color}` }}
                >
                  <MemberAvatar
                    profile={profile}
                    size="lg"
                    className={
                      isAdminCard
                        ? "h-14 w-14"
                        : "h-16 w-16 sm:h-20 sm:w-20"
                    }
                  />
                </div>
                <span
                  className={
                    isAdminCard
                      ? "neu-brand-title text-2xl font-extrabold tracking-tight transition-colors group-hover:text-[#E8481C]"
                      : "neu-brand-title flex items-center gap-1.5 text-sm font-extrabold tracking-[-0.02em] transition-colors group-hover:text-[#E8481C]"
                  }
                  style={
                    isAdminCard
                      ? { fontFamily: "var(--font-malayalam), var(--font-sans)" }
                      : undefined
                  }
                >
                  {profile.name}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="neu-r-lg flex w-full max-w-sm flex-col items-center gap-4 rounded-[36px] p-6">
          <div className="flex flex-col items-center gap-2">
            <div
              className="neu-in-md rounded-full p-1"
              style={{ border: `3px solid ${selected.color}` }}
            >
              <MemberAvatar profile={selected} size="lg" className="h-20 w-20" />
            </div>
            <p
              className="neu-brand-title text-xl font-extrabold tracking-[-0.02em]"
              style={
                selected.isAdmin
                  ? { fontFamily: "var(--font-malayalam), var(--font-sans)" }
                  : undefined
              }
            >
              {selected.name}
            </p>
            {requireAdmin ? (
              <Link
                href="/"
                className="text-xs font-semibold text-[#5F5C57] underline underline-offset-2 transition hover:text-[#E8481C]"
              >
                Switch profile
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setPin("");
                  setError(null);
                  setLockoutSec(0);
                }}
                className="text-xs font-semibold text-[#5F5C57] underline underline-offset-2 transition hover:text-[#E8481C]"
              >
                Switch profile
              </button>
            )}
          </div>

          {/* PIN Dots */}
          <div className="flex items-center gap-3.5">
            {[0, 1, 2, 3].map((idx) => (
              <span
                key={idx}
                className={`h-4 w-4 rounded-full transition ${
                  idx < pin.length
                    ? "bg-[#E8481C] shadow-[2px_2px_5px_rgba(201,58,18,0.4)]"
                    : "neu-in-sm"
                }`}
              />
            ))}
          </div>

          {lockoutSec > 0 ? (
            <div className="neu-in-sm flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-[#C93A12]">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              Locked for {lockoutSec}s due to wrong PINs.
            </div>
          ) : error ? (
            <p className="text-center text-xs font-semibold text-[#C93A12]">{error}</p>
          ) : (
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8D8A85]">
              Enter your 4-digit PIN
            </p>
          )}

          {/* Numeric Keypad */}
          <div className="grid w-full max-w-[228px] grid-cols-3 justify-items-center gap-3">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={submitting || lockoutSec > 0}
                onClick={() => handleDigit(digit)}
                className="neu-btn h-13 w-13 rounded-full text-lg font-extrabold tracking-[-0.02em] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {digit}
              </button>
            ))}
            <div />
            <button
              type="button"
              disabled={submitting || lockoutSec > 0}
              onClick={() => handleDigit("0")}
              className="neu-btn h-13 w-13 rounded-full text-lg font-extrabold tracking-[-0.02em] disabled:cursor-not-allowed disabled:opacity-40"
            >
              0
            </button>
            <button
              type="button"
              disabled={submitting || pin.length === 0}
              onClick={handleBackspace}
              aria-label="Backspace"
              className="neu-btn flex h-13 w-13 items-center justify-center rounded-full text-[#5F5C57] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Delete className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
      </div>
    </main>
  );
}

