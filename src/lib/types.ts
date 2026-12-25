export interface TeamProfile {
  id: string;
  name: string;
  avatar: string;
  photoUrl?: string;
  color: string;
  pin: string;
  isAdmin?: boolean;
}

export type PublicProfile = Omit<TeamProfile, "pin">;

export interface QueuedTrack {
  trackId: string;
  videoId: string;
  title: string;
  author: string;
  thumbnail: string;
  userId: string;
  createdAt: number;
  removeVotes?: string[];
}

export type PlaybackState = "loading" | "playing" | "paused";

export interface UserDailyStats {
  queued: number;
  played: number;
  skipped: number;
}

export interface DailyStatsDoc {
  date: string; // YYYY-MM-DD
  byUser: Record<string, UserDailyStats>;
}

export interface NowPlayingTrack extends QueuedTrack {
  playerState: PlaybackState;
  startedAt: number | null;
  elapsedBeforePauseSec: number;
  durationSec: number | null;
  isMuted: boolean;
  mutedBy?: string | null;
  volume: number;
  skipVotes: string[];
  volumeNudges?: Record<string, number>;
  previousLastPlayedAt: number;
  isFallback?: boolean;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: "info" | "warning" | "success";
  createdAt: number;
}

export interface PinAttemptRecord {
  count: number;
  lockedUntil: number;
}

export interface OfficeStateDoc {
  _id: "office";
  version: number;
  hostSeenAt: number | null;
  nowPlaying: NowPlayingTrack | null;
  queue: QueuedTrack[];
  lastPlayedAt: Record<string, number>;
  awayUsers: string[];
  userSeenAt: Record<string, number>;
  pinAttempts: Record<string, PinAttemptRecord>;
  lastToast: ToastMessage | null;
  priorityTrackId?: string | null;
  fallbackEnabled?: boolean;
  dailyStats?: DailyStatsDoc;
  updatedAt: Date;
}

export interface ScheduledTrack extends QueuedTrack {
  position: number | null; // null when owner is Away (song saved, turn paused)
  etaSec: number | null;
  isAway: boolean;
  round: number | null; // 1, 2, 3 (which turn round this song plays in)
  userSongIndex: number; // 1 = user's 1st queued song, 2 = 2nd, 3 = 3rd
  isPinnedNext?: boolean;
}

export type MyTurnState =
  | { kind: "playing"; title: string }
  | { kind: "up_next"; position: 1; etaSec: number; queuedCount: number }
  | { kind: "waiting"; position: number; etaSec: number; songsAhead: number; queuedCount: number }
  | { kind: "away"; queuedCount: number }
  | { kind: "empty" };

export interface ApiStateSnapshot {
  unchanged: false;
  version: number;
  hostOnline: boolean;
  hostSeenAt: number | null;
  nowPlaying: NowPlayingTrack | null;
  queue: QueuedTrack[];
  upNext: ScheduledTrack[];
  myTurn: MyTurnState;
  activeUserIds: string[];
  eligibleCount: number;
  skipThreshold: number;
  awayUsers: string[];
  lastPlayedAt: Record<string, number>;
  userSeenAt: Record<string, number>;
  lastToast: ToastMessage | null;
  priorityTrackId?: string | null;
  fallbackEnabled?: boolean;
  dailyStats?: DailyStatsDoc;
  serverTime: number;
}

export interface ApiStateUnchanged {
  unchanged: true;
  version: number;
  hostOnline: boolean;
  serverTime: number;
}

export type ApiStateResponse = ApiStateSnapshot | ApiStateUnchanged;

export type ActionPayload =
  | { type: "started"; trackId: string; durationSec?: number }
  | { type: "ended"; trackId: string }
  | { type: "failed"; trackId: string; errorCode?: number }
  | { type: "force_skip"; trackId: string }
  | { type: "start_queue" }
  | { type: "pin_next"; trackId: string }
  | { type: "clear_queue" }
  | { type: "toggle_fallback" }
  | { type: "toggle_pause"; trackId: string }
  | { type: "seek"; trackId: string; positionSec: number }
  | { type: "toggle_mute" }
  | { type: "set_volume"; volume: number }
  | { type: "nudge_volume"; trackId: string; delta: 1 | -1 }
  | { type: "vote_skip"; trackId: string }
  | { type: "vote_remove"; trackId: string }
  | { type: "pull_my_song"; trackId: string }
  | { type: "toggle_away" };

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  author: string;
  thumbnail: string;
  durationSec: number | null;
}

export interface SearchApiResponse {
  results: YouTubeSearchResult[];
  cached: boolean;
  configured: boolean;
  source?: "api" | "cache" | "fallback";
  resolvedFromSpotify?: string;
  error?: string;
}

