import type {
  ActionPayload,
  ApiStateResponse,
  PublicProfile,
  QueuedTrack,
  SearchApiResponse,
} from "@/lib/types";

const TOKEN_STORAGE_KEY = "vibebox_token";
const PROFILE_STORAGE_KEY = "vibebox_profile";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getStoredProfile(): PublicProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PublicProfile) : null;
  } catch {
    return null;
  }
}

export function saveSession(token: string, profile: PublicProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(PROFILE_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function buildHeaders(extra?: Record<string, string>): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(extra ?? {}),
  };
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export class ApiError extends Error {
  status: number;
  retryAfterSec?: number;

  constructor(message: string, status: number, retryAfterSec?: number) {
    super(message);
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    retryAfterSec?: number;
  };
  if (!res.ok) {
    throw new ApiError(
      data.error || `Request failed (${res.status}).`,
      res.status,
      data.retryAfterSec
    );
  }
  return data;
}

export async function fetchTeam(): Promise<{ profiles: PublicProfile[] }> {
  const res = await fetch("/api/team", {
    method: "GET",
    cache: "no-store",
  });
  return parseJson(res);
}

export async function loginWithPin(payload: {
  userId: string;
  pin: string;
}): Promise<{ token: string; profile: PublicProfile }> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export async function fetchState(options?: {
  since?: number | null;
  isHost?: boolean;
}): Promise<ApiStateResponse> {
  const params = new URLSearchParams();
  if (typeof options?.since === "number") {
    params.set("since", String(options.since));
  }
  if (options?.isHost) {
    params.set("host", "1");
  }
  const qs = params.toString();
  const res = await fetch(`/api/state${qs ? `?${qs}` : ""}`, {
    method: "GET",
    headers: buildHeaders(),
    cache: "no-store",
  });
  return parseJson<ApiStateResponse>(res);
}

export async function addTrack(payload: {
  url: string;
}): Promise<{ track: QueuedTrack; autoStarted: boolean; version: number }> {
  const res = await fetch("/api/tracks", {
    method: "POST",
    headers: buildHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export async function deleteTrack(
  trackId: string
): Promise<{ ok: boolean; version: number }> {
  const res = await fetch(`/api/tracks/${encodeURIComponent(trackId)}`, {
    method: "DELETE",
    headers: buildHeaders(),
  });
  return parseJson(res);
}

export async function searchYouTube(
  query: string,
  signal?: AbortSignal
): Promise<SearchApiResponse> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
    method: "GET",
    headers: buildHeaders(),
    cache: "no-store",
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as Partial<SearchApiResponse>;
  if (!res.ok) {
    if (data.configured === false) {
      return {
        results: [],
        cached: false,
        configured: false,
        error:
          data.error ||
          "Song search isn't configured yet. Paste a YouTube link directly!",
      };
    }
    throw new ApiError(
      data.error || `Search failed (${res.status}).`,
      res.status
    );
  }
  return {
    results: data.results ?? [],
    cached: Boolean(data.cached),
    configured: data.configured !== false,
    source: data.source,
    resolvedFromSpotify: data.resolvedFromSpotify,
    error: data.error,
  };
}

export async function sendAction(
  payload: ActionPayload
): Promise<{ ok: boolean; ignored?: boolean; version: number }> {
  const res = await fetch("/api/action", {
    method: "POST",
    headers: buildHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}
