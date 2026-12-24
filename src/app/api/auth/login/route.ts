import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { signToken } from "@/lib/auth";
import { checkPinLockout, recordPinFailure } from "@/lib/scheduler";
import { mutateState } from "@/lib/stateService";
import { findProfileById, PIN_MAX_ATTEMPTS } from "@/lib/team";
import type { PublicProfile } from "@/lib/types";

function safePinEquals(input: string, expected: string): boolean {
  const a = Buffer.from(input, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      userId?: unknown;
      pin?: unknown;
    } | null;

    const userId = typeof body?.userId === "string" ? body.userId : "";
    const pin = typeof body?.pin === "string" ? body.pin.trim() : "";

    const profile = findProfileById(userId);
    if (!profile) {
      return NextResponse.json(
        { error: "Unknown team member." },
        { status: 400 }
      );
    }

    if (!/^\d{4}$/.test(pin)) {
      return NextResponse.json(
        { error: "PIN must be 4 digits." },
        { status: 400 }
      );
    }

    const outcome = await mutateState<
      | { ok: true }
      | { ok: false; status: number; error: string; retryAfterSec?: number }
    >((draft, now) => {
      const existing = draft.pinAttempts[profile.id];
      const lock = checkPinLockout(existing, now);
      if (lock.locked) {
        return {
          changed: false,
          result: {
            ok: false,
            status: 429,
            error: `Too many wrong PINs. Try again in ${lock.retryAfterSec}s.`,
            retryAfterSec: lock.retryAfterSec,
          },
        };
      }

      if (safePinEquals(pin, profile.pin)) {
        const hadAttempts = Boolean(existing);
        if (hadAttempts) {
          const nextAttempts = { ...draft.pinAttempts };
          delete nextAttempts[profile.id];
          return {
            changed: true,
            result: { ok: true },
            next: { pinAttempts: nextAttempts },
          };
        }
        return { changed: false, result: { ok: true } };
      }

      const nextRecord = recordPinFailure(existing, now);
      const nextAttempts = {
        ...draft.pinAttempts,
        [profile.id]: nextRecord,
      };
      const newLock = checkPinLockout(nextRecord, now);
      const remaining = Math.max(0, PIN_MAX_ATTEMPTS - nextRecord.count);

      return {
        changed: true,
        result: newLock.locked
          ? {
              ok: false,
              status: 429,
              error: `5 wrong attempts — locked for ${newLock.retryAfterSec}s.`,
              retryAfterSec: newLock.retryAfterSec,
            }
          : {
              ok: false,
              status: 401,
              error: `Wrong PIN (${remaining} ${remaining === 1 ? "try" : "tries"} left).`,
            },
        next: { pinAttempts: nextAttempts },
      };
    });

    if (!outcome.result.ok) {
      return NextResponse.json(
        {
          error: outcome.result.error,
          retryAfterSec: outcome.result.retryAfterSec,
        },
        { status: outcome.result.status }
      );
    }

    const token = signToken(profile.id, Boolean(profile.isAdmin));
    const publicProfile: PublicProfile = {
      id: profile.id,
      name: profile.name,
      avatar: profile.avatar,
      color: profile.color,
      isAdmin: profile.isAdmin,
    };

    return NextResponse.json(
      { token, profile: publicProfile },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Login failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

