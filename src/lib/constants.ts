export const MAX_SONGS_PER_USER = 10;
export const MAX_QUEUE_TOTAL = 50;
export const MAX_TRACK_DURATION_SEC = 420; // 7 minutes
export const ESTIMATED_TRACK_SEC = 225; // 3m 45s estimate for ~ETA
export const HOST_ONLINE_WINDOW_MS = 15_000; // 15 seconds
export const ACTIVE_USER_WINDOW_MS = 30 * 60 * 1000; // 30 minutes
export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes

export const HOST_POLL_INTERVAL_MS = 3_000;
export const MEMBER_POLL_INTERVAL_MS = 10_000;

export const VOTE_SKIP_THRESHOLD = 3;
export const VOTE_REMOVE_THRESHOLD = 3;

export const FALLBACK_USER_ID = "vibebox_radio";

/**
 * Curated embeddable chill instrumental tracks played only when
 * the Host enables "Never Silent" and the queue is completely empty.
 */
export const IDLE_FALLBACK_TRACKS = [
  {
    videoId: "jfKfPfyJRdk",
    title: "lofi hip hop radio — beats to relax/study to",
    author: "Lofi Girl",
    thumbnail: "https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg",
  },
  {
    videoId: "4xDzrJKXOOY",
    title: "synthwave radio — beats to chill/game to",
    author: "Lofi Girl",
    thumbnail: "https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg",
  },
  {
    videoId: "rUxyKA_-grg",
    title: "lofi hip hop radio — beats to sleep/chill to",
    author: "Lofi Girl",
    thumbnail: "https://i.ytimg.com/vi/rUxyKA_-grg/hqdefault.jpg",
  },
] as const;

