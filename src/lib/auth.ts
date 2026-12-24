import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { findProfileById } from "@/lib/team";

export interface SessionPayload {
  userId: string;
  isAdmin: boolean;
  iat: number;
}

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET is not set in environment variables.");
  }
  return secret;
}

function hmacSign(data: string): string {
  return createHmac("sha256", getSecret()).update(data).digest("base64url");
}

export function signToken(userId: string, isAdmin: boolean): string {
  const payload: SessionPayload = { userId, isAdmin, iat: Date.now() };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = hmacSign(encoded);
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string | null): SessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const expected = hmacSign(encoded);
    const a = Buffer.from(sig, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return null;
    }
    const decoded = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<SessionPayload>;

    if (typeof decoded.userId !== "string") return null;
    const profile = findProfileById(decoded.userId);
    if (!profile) return null;

    return {
      userId: profile.id,
      isAdmin: Boolean(profile.isAdmin),
      iat: typeof decoded.iat === "number" ? decoded.iat : 0,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: NextRequest): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export type AuthCheckResult =
  | { ok: true; session: SessionPayload }
  | { ok: false; response: NextResponse };

export function requireAuth(req: NextRequest): AuthCheckResult {
  const token = extractBearerToken(req);
  const session = verifyToken(token);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Please log in first." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }
  return { ok: true, session };
}

export function requireAdmin(req: NextRequest): AuthCheckResult {
  const auth = requireAuth(req);
  if (!auth.ok) return auth;
  if (!auth.session.isAdmin) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Only the Admin soundbar account can perform this action." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }
  return auth;
}

