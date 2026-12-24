import type { PublicProfile, TeamProfile } from "@/lib/types";

export {
  ACTIVE_USER_WINDOW_MS,
  ESTIMATED_TRACK_SEC,
  HOST_ONLINE_WINDOW_MS,
  HOST_POLL_INTERVAL_MS,
  MAX_QUEUE_TOTAL,
  MAX_SONGS_PER_USER,
  MAX_TRACK_DURATION_SEC,
  MEMBER_POLL_INTERVAL_MS,
  PIN_LOCKOUT_MS,
  PIN_MAX_ATTEMPTS,
} from "@/lib/constants";

/**
 * SERVER-ONLY single edit point for the 8 hardcoded office profiles & PINs.
 * Never import this file inside "use client" components — use /api/team instead.
 */
export const TEAM_PROFILES: TeamProfile[] = [
  { id: "u1", name: "Shanu", avatar: "🎧", color: "#10b981", pin: "1111", isAdmin: true },
  { id: "u2", name: "Alex", avatar: "🔥", color: "#f59e0b", pin: "2222" },
  { id: "u3", name: "Maya", avatar: "🌙", color: "#8b5cf6", pin: "3333" },
  { id: "u4", name: "Rahul", avatar: "⚡", color: "#3b82f6", pin: "4444" },
  { id: "u5", name: "Priya", avatar: "🌸", color: "#ec4899", pin: "5555" },
  { id: "u6", name: "Arun", avatar: "🎸", color: "#06b6d4", pin: "6666" },
  { id: "u7", name: "Neha", avatar: "☀️", color: "#eab308", pin: "7777" },
  { id: "u8", name: "Vikram", avatar: "🚀", color: "#f97316", pin: "8888" },
];

export function getPublicProfiles(): PublicProfile[] {
  return TEAM_PROFILES.map(({ pin: _pin, ...rest }) => {
    void _pin;
    return rest;
  });
}

export function findProfileById(userId: string): TeamProfile | undefined {
  return TEAM_PROFILES.find((p) => p.id === userId);
}

export function getDisplayName(userId: string): string {
  return findProfileById(userId)?.name ?? "Guest";
}
