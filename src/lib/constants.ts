export const MAX_SONGS_PER_USER = 10;
export const MAX_QUEUE_TOTAL = 50;
export const MAX_TRACK_DURATION_SEC = 420; // 7 minutes
export const ESTIMATED_TRACK_SEC = 225; // 3m 45s estimate for ~ETA
export const HOST_ONLINE_WINDOW_MS = 20_000; // 20 seconds (4× host poll interval)
export const ACTIVE_USER_WINDOW_MS = 30 * 60 * 1000; // 30 minutes
export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes

export const HOST_POLL_INTERVAL_MS = 5_000;
export const MEMBER_POLL_INTERVAL_MS = 20_000;

export const VOTE_SKIP_THRESHOLD = 3;
export const VOTE_REMOVE_THRESHOLD = 3;

export const FALLBACK_USER_ID = "vibebox_radio";

/**
 * Curated embeddable chill instrumental tracks played only when
 * the Host enables "Never Silent" and the queue is completely empty.
 */
export const IDLE_FALLBACK_TRACKS = [
  {
    videoId: "3iZfYgPndo0",
    title: "First Date Lofi — Chill Background Music",
    author: "Lofi-Beats-By-Shrey",
    thumbnail: "https://i.ytimg.com/vi/3iZfYgPndo0/hqdefault.jpg",
  },
  {
    videoId: "A1zJ4C5qht4",
    title: "Waiting For You — Lofi Hip Hop Instrumental",
    author: "Lofi-Beats-By-Shrey",
    thumbnail: "https://i.ytimg.com/vi/A1zJ4C5qht4/hqdefault.jpg",
  },
  {
    videoId: "So-suMsWyig",
    title: "Chill Study & Relax Lofi Beats",
    author: "Lofi-Beats-By-Shrey",
    thumbnail: "https://i.ytimg.com/vi/So-suMsWyig/hqdefault.jpg",
  },
  {
    videoId: "O6nMNPQ4Vf0",
    title: "Chill Lo-Fi Guitar Instrumental — Chilling",
    author: "HoobeZa",
    thumbnail: "https://i.ytimg.com/vi/O6nMNPQ4Vf0/hqdefault.jpg",
  },
] as const;

