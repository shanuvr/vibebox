const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts a valid 11-character YouTube video ID from common URL formats
 * (watch?v=, youtu.be/, shorts/, music.youtube.com, embed/, live/) or raw ID.
 * Automatically ignores playlist/timestamp params (&list=, &t=, &index=, &si=).
 */
export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const allowedHosts = new Set([
    "youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
    "youtube-nocookie.com",
  ]);
  if (!allowedHosts.has(host)) {
    return null;
  }

  if (host === "youtu.be") {
    const seg = parsed.pathname.split("/").filter(Boolean)[0];
    return seg && VIDEO_ID_REGEX.test(seg) ? seg : null;
  }

  const vParam = parsed.searchParams.get("v");
  if (vParam && VIDEO_ID_REGEX.test(vParam)) {
    return vParam;
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (
    segments.length >= 2 &&
    (segments[0] === "shorts" ||
      segments[0] === "embed" ||
      segments[0] === "live" ||
      segments[0] === "v")
  ) {
    return VIDEO_ID_REGEX.test(segments[1]) ? segments[1] : null;
  }

  return null;
}

export function getThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export interface YouTubeMetadata {
  title: string;
  author: string;
  thumbnail: string;
}

/**
 * Fetches title & channel name via YouTube's free keyless oEmbed endpoint.
 * Falls back gracefully to a safe placeholder + hqdefault thumbnail.
 */
export async function fetchYouTubeMetadata(
  videoId: string
): Promise<YouTubeMetadata> {
  const fallback: YouTubeMetadata = {
    title: `YouTube Track (${videoId})`,
    author: "YouTube",
    thumbnail: getThumbnailUrl(videoId),
  };

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;

    const res = await fetch(oembedUrl, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });

    if (!res.ok) {
      return fallback;
    }

    const data = (await res.json()) as {
      title?: unknown;
      author_name?: unknown;
      thumbnail_url?: unknown;
    };

    const title =
      typeof data.title === "string" && data.title.trim()
        ? data.title.trim()
        : fallback.title;
    const author =
      typeof data.author_name === "string" && data.author_name.trim()
        ? data.author_name.trim()
        : fallback.author;
    const thumbnail =
      typeof data.thumbnail_url === "string" && data.thumbnail_url.trim()
        ? data.thumbnail_url.trim()
        : fallback.thumbnail;

    return { title, author, thumbnail };
  } catch {
    return fallback;
  }
}

