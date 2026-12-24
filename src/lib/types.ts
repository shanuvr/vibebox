export interface TeamProfile {
  id: string;
  name: string;
  avatar: string;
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
}

export type PlaybackState = "loading" | "playing" | "paused";

export interface NowPlayingTrack extends QueuedTrack {
  playerState: PlaybackState;
  startedAt: number | null;
  elapsedBeforePauseSec: number;
  durationSec: number | null;
  isMuted: boolean;
  volume: number;
  skipVotes: string[];
  previousLastPlayedAt: number;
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
  updatedAt: Date;
}

export interface ScheduledTrack extends QueuedTrack {
  position: number | null; // null when owner is Away (song saved, turn paused)
  etaSec: number | null;
  isAway: boolean;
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
  | { type: "toggle_pause"; trackId: string }
  | { type: "toggle_mute" }
  | { type: "set_volume"; volume: number }
  | { type: "vote_skip"; trackId: string }
  | { type: "pull_my_song"; trackId: string }
  | { type: "toggle_away" };

