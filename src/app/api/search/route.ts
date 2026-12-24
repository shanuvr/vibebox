import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import type { YouTubeSearchResult } from "@/lib/types";
import { getThumbnailUrl } from "@/lib/youtube";

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_CACHE_ENTRIES = 100;
const RATE_WINDOW_MS = 60 * 1000; // 1 minute
const MAX_UNCACHED_PER_WINDOW = 15;
const MAX_RESULTS = 8;

interface CacheEntry {
  expiresAt: number;
  results: YouTubeSearchResult[];
}

const searchCache = new Map<string, CacheEntry>();
const userRateMap = new Map<string, { windowStart: number; count: number }>();

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, num: string) =>
      String.fromCodePoint(Number.parseInt(num, 10))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    );
}

function parseIsoDurationSec(iso: string | undefined): number | null {
  if (!iso) return null;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso);
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const mins = Number(match[2] ?? 0);
  const secs = Number(match[3] ?? 0);
  const total = hours * 3600 + mins * 60 + secs;
  return total > 0 ? total : null;
}

function checkRateLimit(userId: string, now: number): boolean {
  const existing = userRateMap.get(userId);
  if (!existing || now - existing.windowStart >= RATE_WINDOW_MS) {
    userRateMap.set(userId, { windowStart: now, count: 1 });
    return true;
  }
  if (existing.count >= MAX_UNCACHED_PER_WINDOW) {
    return false;
  }
  existing.count += 1;
  return true;
}

function pruneCache(now: number): void {
  for (const [key, entry] of searchCache) {
    if (entry.expiresAt <= now) {
      searchCache.delete(key);
    }
  }
  while (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (!oldestKey) break;
    searchCache.delete(oldestKey);
  }
}

function isSpotifyTrackUrl(input: string): string | null {
  try {
    const parsed = new URL(input.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (host !== "open.spotify.com") return null;
    if (!/^(\/intl-[a-z]{2})?\/track\/[A-Za-z0-9]+/i.test(parsed.pathname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function resolveSpotifyTrackTitle(spotifyUrl: string): Promise<string | null> {
  try {
    const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(
      spotifyUrl
    )}`;
    const res = await fetch(oembedUrl, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: unknown };
    return typeof data.title === "string" && data.title.trim()
      ? data.title.trim()
      : null;
  } catch {
    return null;
  }
}

function parseTextDurationSec(text: string | undefined): number | null {
  if (!text) return null;
  const parts = text.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

/**
 * Zero-key backup search parsing ytInitialData from YouTube's public search page.
 * Used automatically when YOUTUBE_API_KEY is missing or hits daily quota.
 */
async function searchViaYouTubeFallback(
  query: string
): Promise<YouTubeSearchResult[]> {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      query
    )}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match = /var ytInitialData = (\{[\s\S]+?\});<\/script>/.exec(html);
    if (!match) return [];

    const data = JSON.parse(match[1]) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data.contents?.twoColumnSearchResultsRenderer?.primaryContents
        ?.sectionListRenderer?.contents ?? [];
    const results: YouTubeSearchResult[] = [];
    const seen = new Set<string>();

    for (const sec of sections) {
      const items = sec.itemSectionRenderer?.contents ?? [];
      for (const item of items) {
        const vr = item.videoRenderer;
        if (!vr?.videoId || vr.videoId.length !== 11 || seen.has(vr.videoId)) {
          continue;
        }
        seen.add(vr.videoId);
        const title =
          vr.title?.runs?.map((r) => r.text ?? "").join("").trim() ||
          `YouTube Track (${vr.videoId})`;
        const author =
          vr.ownerText?.runs?.map((r) => r.text ?? "").join("").trim() ||
          "YouTube";
        results.push({
          videoId: vr.videoId,
          title,
          author,
          thumbnail: getThumbnailUrl(vr.videoId),
          durationSec: parseTextDurationSec(vr.lengthText?.simpleText),
        });
        if (results.length >= MAX_RESULTS) return results;
      }
    }
    return results;
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if (!auth.ok) return auth.response;

  const headers = { "Cache-Control": "no-store" };
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();

  const rawQuery = req.nextUrl.searchParams.get("q") ?? "";
  let normalized = rawQuery.trim().replace(/\s+/g, " ");
  let resolvedFromSpotify: string | undefined;

  const spotifyUrl = isSpotifyTrackUrl(normalized);
  if (spotifyUrl) {
    const title = await resolveSpotifyTrackTitle(spotifyUrl);
    if (!title) {
      return NextResponse.json(
        {
          results: [],
          cached: false,
          configured: true,
          error:
            "Could not read that Spotify track link. Try searching the song name instead.",
        },
        { status: 400, headers }
      );
    }
    resolvedFromSpotify = title;
    normalized = title;
  }

  if (normalized.length < 2) {
    return NextResponse.json(
      { results: [], cached: false, configured: true },
      { headers }
    );
  }

  if (normalized.length > 200) {
    return NextResponse.json(
      {
        results: [],
        cached: false,
        configured: true,
        error: "Search query is too long (max 200 characters).",
      },
      { status: 400, headers }
    );
  }

  const cacheKey = normalized.toLowerCase();
  const now = Date.now();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return NextResponse.json(
      {
        results: cached.results,
        cached: true,
        configured: true,
        source: "cache",
        resolvedFromSpotify,
      },
      { headers }
    );
  }

  if (!checkRateLimit(auth.session.userId, now)) {
    return NextResponse.json(
      {
        results: [],
        cached: false,
        configured: true,
        error: "Too many searches in a row — wait a few seconds and try again.",
      },
      { status: 429, headers }
    );
  }

  if (!apiKey) {
    const fallbackResults = await searchViaYouTubeFallback(normalized);
    if (fallbackResults.length > 0) {
      pruneCache(now);
      searchCache.set(cacheKey, {
        expiresAt: now + CACHE_TTL_MS,
        results: fallbackResults,
      });
    }
    return NextResponse.json(
      {
        results: fallbackResults,
        cached: false,
        configured: true,
        source: "fallback",
        resolvedFromSpotify,
      },
      { headers }
    );
  }

  try {
    const searchUrl = new URL("https://www.googleapis.com/youtube/v3/search");
    searchUrl.searchParams.set("part", "snippet");
    searchUrl.searchParams.set("type", "video");
    searchUrl.searchParams.set("videoEmbeddable", "true");
    searchUrl.searchParams.set("safeSearch", "none");
    searchUrl.searchParams.set("maxResults", String(MAX_RESULTS));
    searchUrl.searchParams.set("q", normalized);
    searchUrl.searchParams.set("key", apiKey);

    const searchRes = await fetch(searchUrl.toString(), {
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });

    if (!searchRes.ok) {
      const errBody = (await searchRes.json().catch(() => null)) as {
        error?: { message?: string; errors?: Array<{ reason?: string }> };
      } | null;
      const reason = errBody?.error?.errors?.[0]?.reason;
      if (reason === "quotaExceeded" || searchRes.status === 403) {
        const fallbackResults = await searchViaYouTubeFallback(normalized);
        if (fallbackResults.length > 0) {
          pruneCache(now);
          searchCache.set(cacheKey, {
            expiresAt: now + CACHE_TTL_MS,
            results: fallbackResults,
          });
          return NextResponse.json(
            {
              results: fallbackResults,
              cached: false,
              configured: true,
              source: "fallback",
              resolvedFromSpotify,
            },
            { headers }
          );
        }
      }
      const message =
        reason === "quotaExceeded"
          ? "Daily YouTube search quota reached. You can still paste YouTube links directly!"
          : errBody?.error?.message || "YouTube search failed.";
      return NextResponse.json(
        {
          results: [],
          cached: false,
          configured: true,
          error: message,
        },
        { status: searchRes.status === 403 ? 429 : 502, headers }
      );
    }

    const searchData = (await searchRes.json()) as {
      items?: Array<{
        id?: { videoId?: string };
        snippet?: {
          title?: string;
          channelTitle?: string;
          thumbnails?: {
            medium?: { url?: string };
            high?: { url?: string };
            default?: { url?: string };
          };
        };
      }>;
    };

    const items = (searchData.items ?? []).filter(
      (item): item is { id: { videoId: string }; snippet?: NonNullable<typeof item.snippet> } =>
        typeof item.id?.videoId === "string" && item.id.videoId.length === 11
    );

    if (items.length === 0) {
      pruneCache(now);
      searchCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, results: [] });
      return NextResponse.json(
        { results: [], cached: false, configured: true },
        { headers }
      );
    }

    // Fetch exact durations in one batched call (costs only 1 quota unit)
    const durationMap = new Map<string, number | null>();
    try {
      const videosUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
      videosUrl.searchParams.set("part", "contentDetails");
      videosUrl.searchParams.set("id", items.map((i) => i.id.videoId).join(","));
      videosUrl.searchParams.set("key", apiKey);

      const videosRes = await fetch(videosUrl.toString(), {
        signal: AbortSignal.timeout(4000),
        cache: "no-store",
      });

      if (videosRes.ok) {
        const videosData = (await videosRes.json()) as {
          items?: Array<{
            id?: string;
            contentDetails?: { duration?: string };
          }>;
        };
        for (const v of videosData.items ?? []) {
          if (v.id) {
            durationMap.set(v.id, parseIsoDurationSec(v.contentDetails?.duration));
          }
        }
      }
    } catch {
      // Duration enrichment is best-effort; results still work without it.
    }

    const results: YouTubeSearchResult[] = items.map((item) => {
      const videoId = item.id.videoId;
      const snippet = item.snippet;
      const title = snippet?.title
        ? decodeHtmlEntities(snippet.title.trim())
        : `YouTube Track (${videoId})`;
      const author = snippet?.channelTitle
        ? decodeHtmlEntities(snippet.channelTitle.trim())
        : "YouTube";
      const thumbnail =
        snippet?.thumbnails?.medium?.url ??
        snippet?.thumbnails?.high?.url ??
        snippet?.thumbnails?.default?.url ??
        getThumbnailUrl(videoId);

      return {
        videoId,
        title,
        author,
        thumbnail,
        durationSec: durationMap.get(videoId) ?? null,
      };
    });

    pruneCache(now);
    searchCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, results });

    return NextResponse.json(
      {
        results,
        cached: false,
        configured: true,
        source: "api",
        resolvedFromSpotify,
      },
      { headers }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not search YouTube right now.";
    return NextResponse.json(
      { results: [], cached: false, configured: true, error: message },
      { status: 500, headers }
    );
  }
}
