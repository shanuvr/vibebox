"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  Clock,
  Link2,
  Loader2,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { addTrack, searchYouTube } from "@/lib/apiClient";
import { MAX_SONGS_PER_USER, MAX_TRACK_DURATION_SEC } from "@/lib/constants";
import type { YouTubeSearchResult } from "@/lib/types";
import { extractYouTubeId } from "@/lib/youtube";

const RECENT_SEARCHES_KEY = "vibebox_recent_searches";

interface SongSearchModalProps {
  initialQuery?: string;
  nowPlayingVideoId: string | null;
  nowPlayingLive?: boolean;
  queuedVideoIds: string[];
  userQueuedCount: number;
  onClose: () => void;
  onAdded?: (info: { title: string; autoStarted: boolean }) => void;
}

function formatDuration(sec: number | null): string | null {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return null;
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSecs = Math.floor(sec % 60);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, "0")}:${remSecs
      .toString()
      .padStart(2, "0")}`;
  }
  return `${mins}:${remSecs.toString().padStart(2, "0")}`;
}

function loadRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string").slice(0, 4)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (clean.length < 2) return loadRecentSearches();
  const prev = loadRecentSearches();
  const next = [
    clean,
    ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, 4);
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function SongSearchModal({
  initialQuery = "",
  nowPlayingVideoId,
  nowPlayingLive = true,
  queuedVideoIds,
  userQueuedCount,
  onClose,
  onAdded,
}: SongSearchModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [searchSource, setSearchSource] = useState<
    "api" | "cache" | "fallback" | null
  >(null);
  const [resolvedFromSpotify, setResolvedFromSpotify] = useState<string | null>(
    null
  );
  const [searchError, setSearchError] = useState<string | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadRecentSearches()
  );

  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Set<string>>(() => new Set());
  const [actionFeedback, setActionFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);

  const detectedVideoId = extractYouTubeId(query);
  const queuedSet = new Set(queuedVideoIds);
  const slotsFull = userQueuedCount >= MAX_SONGS_PER_USER;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const runSearch = useCallback(async (term: string) => {
    const trimmed = term.trim();
    if (trimmed.length < 2 || extractYouTubeId(trimmed)) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setSearchError(null);

    try {
      const res = await searchYouTube(trimmed, controller.signal);
      if (controller.signal.aborted) return;

      setConfigured(res.configured);
      setSearchSource(res.source ?? null);
      setResolvedFromSpotify(res.resolvedFromSpotify ?? null);
      setResults(res.results);
      setHasSearched(true);

      if (!res.configured) {
        setSearchError(
          res.error ||
            "Song search isn't configured yet. Paste a YouTube link directly!"
        );
      } else {
        setSearchError(res.error ?? null);
        setRecentSearches(saveRecentSearch(res.resolvedFromSpotify ?? trimmed));
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setHasSearched(true);
      setResults([]);
      setSearchError(
        err instanceof Error ? err.message : "Could not search YouTube."
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    const trimmed = query.trim();
    if (trimmed.length < 2 || detectedVideoId) {
      abortRef.current?.abort();
      return;
    }

    debounceRef.current = window.setTimeout(() => {
      void runSearch(trimmed);
    }, 400);

    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [query, detectedVideoId, runSearch]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (detectedVideoId) {
      void handleAddVideo(detectedVideoId);
      return;
    }
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    void runSearch(query);
  };

  const handleAddVideo = async (videoId: string) => {
    setAddingId(videoId);
    setActionFeedback(null);

    try {
      const res = await addTrack({
        url: `https://www.youtube.com/watch?v=${videoId}`,
      });
      setAddedIds((prev) => {
        const next = new Set(prev);
        next.add(videoId);
        return next;
      });
      setActionFeedback({
        tone: "success",
        message: res.autoStarted
          ? `Playing now: "${res.track.title}"`
          : `Added to queue: "${res.track.title}"`,
      });
      onAdded?.({ title: res.track.title, autoStarted: res.autoStarted });

      if (detectedVideoId === videoId) {
        setQuery("");
      }
    } catch (err) {
      setActionFeedback({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not add song.",
      });
    } finally {
      setAddingId(null);
    }
  };

  const showResultsArea = !detectedVideoId && query.trim().length >= 2;

  return (
    <div
      className="neu-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-[#1A1A1A]/30 p-2.5 backdrop-blur-[3px] sm:items-start sm:px-4 sm:pt-16 sm:pb-6"
      role="dialog"
      aria-modal="true"
      aria-label="Search and add a YouTube song"
      onClick={onClose}
    >
      <div
        className="neu-modal-in neu-r-lg flex max-h-[88dvh] w-full max-w-2xl flex-col gap-3 rounded-[28px] p-4 sm:max-h-[82dvh] sm:gap-3.5 sm:rounded-[32px] sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 px-0.5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-extrabold tracking-[-0.03em] text-[#1A1A1A]">
              Add a Song
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold tabular-nums ${
                slotsFull
                  ? "bg-[#E8481C]/15 text-[#C93A12]"
                  : "neu-in-sm text-[#5F5C57]"
              }`}
            >
              Queued: {userQueuedCount}/{MAX_SONGS_PER_USER}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close song search"
            className="neu-btn flex h-8 w-8 items-center justify-center rounded-full text-[#5F5C57]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search Input */}
        <form onSubmit={handleSubmit} className="flex shrink-0 items-center gap-2">
          <div className="neu-input flex flex-1 items-center gap-2.5 rounded-full px-4 py-2.5">
            {detectedVideoId ? (
              <Link2 className="h-4 w-4 shrink-0 text-[#E8481C]" />
            ) : (
              <Search className="h-4 w-4 shrink-0 text-[#8D8A85]" />
            )}
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                const val = e.target.value;
                setQuery(val);
                setActionFeedback(null);
                if (val.trim().length < 2) {
                  setResults([]);
                  setHasSearched(false);
                  setSearchError(null);
                }
              }}
              placeholder="Search songs, artists, or paste a YouTube / Spotify link..."
              className="w-full bg-transparent text-sm font-medium text-[#1A1A1A] outline-none placeholder:text-[#8D8A85]"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setResults([]);
                  setHasSearched(false);
                  setSearchError(null);
                  setActionFeedback(null);
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="text-[#8D8A85] transition hover:text-[#1A1A1A]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={
              loading ||
              addingId !== null ||
              (detectedVideoId ? slotsFull : query.trim().length < 2)
            }
            className="neu-btn-accent inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
          >
            {detectedVideoId ? (
              addingId === detectedVideoId ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Adding...
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  Add Link
                </>
              )
            ) : loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Searching...
              </>
            ) : (
              "Search"
            )}
          </button>
        </form>

        {/* Action Feedback Toast */}
        {actionFeedback && (
          <div
            className={`neu-in-sm flex shrink-0 items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-semibold ${
              actionFeedback.tone === "success"
                ? "text-[#16A34A]"
                : "text-[#C93A12]"
            }`}
          >
            {actionFeedback.tone === "success" ? (
              <Check className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">{actionFeedback.message}</span>
          </div>
        )}

        {/* Body */}
        <div className="neu-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {/* Direct URL Detected Card */}
          {detectedVideoId && (
            <div className="neu-r-sm flex items-center justify-between gap-3 rounded-2xl p-3">
              <div className="flex min-w-0 items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`https://i.ytimg.com/vi/${detectedVideoId}/hqdefault.jpg`}
                  alt="YouTube track preview"
                  className="h-12 w-20 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#1A1A1A]">
                    YouTube link detected
                  </p>
                  <p className="truncate text-[11px] font-medium text-[#5F5C57]">
                    ID: {detectedVideoId} · Ready to add directly
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={
                  addingId === detectedVideoId ||
                  nowPlayingVideoId === detectedVideoId ||
                  queuedSet.has(detectedVideoId) ||
                  addedIds.has(detectedVideoId) ||
                  slotsFull
                }
                onClick={() => void handleAddVideo(detectedVideoId)}
                className="neu-btn-accent inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-45"
              >
                {nowPlayingVideoId === detectedVideoId ? (
                  "Playing"
                ) : queuedSet.has(detectedVideoId) ||
                  addedIds.has(detectedVideoId) ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Added
                  </>
                ) : addingId === detectedVideoId ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" /> Add
                  </>
                )}
              </button>
            </div>
          )}

          {/* Spotify Resolution Banner */}
          {!detectedVideoId && resolvedFromSpotify && !loading && (
            <div className="neu-in-sm flex shrink-0 items-center gap-2 rounded-2xl px-3.5 py-2 text-[11px] font-semibold text-[#16A34A]">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Matched from Spotify: {resolvedFromSpotify}
              </span>
            </div>
          )}

          {/* Error / Setup Notice */}
          {!detectedVideoId && searchError && (
            <div className="neu-in-sm flex items-start gap-2.5 rounded-2xl px-4 py-3 text-xs font-medium text-[#C93A12]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">{searchError}</p>
                {!configured && (
                  <p className="text-[11px] text-[#5F5C57]">
                    Tip: Paste any YouTube URL above to add songs immediately.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Loading Skeletons */}
          {showResultsArea && loading && (
            <div className="flex flex-col gap-2">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="neu-r-sm flex animate-pulse items-center gap-3 rounded-2xl p-2.5"
                >
                  <div className="h-12 w-[84px] shrink-0 rounded-xl bg-[#D8D5D0]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-3/4 rounded-full bg-[#D8D5D0]" />
                    <div className="h-2.5 w-1/3 rounded-full bg-[#E0DDD8]" />
                  </div>
                  <div className="h-8 w-16 shrink-0 rounded-full bg-[#D8D5D0]" />
                </div>
              ))}
            </div>
          )}

          {/* Search Results */}
          {showResultsArea && !loading && results.length > 0 && (
            <ul className="flex flex-col gap-2">
              {results.map((item) => {
                const isPlaying = nowPlayingVideoId === item.videoId;
                const isQueued =
                  queuedSet.has(item.videoId) || addedIds.has(item.videoId);
                const isAdding = addingId === item.videoId;
                const durationLabel = formatDuration(item.durationSec);
                const isOverCap =
                  item.durationSec !== null &&
                  item.durationSec > MAX_TRACK_DURATION_SEC;

                return (
                  <li
                    key={item.videoId}
                    className="neu-r-sm flex min-w-0 items-center gap-2.5 rounded-2xl p-2 transition sm:gap-3 sm:p-2.5"
                  >
                    <div className="relative h-11 w-[74px] shrink-0 overflow-hidden rounded-xl bg-black/10 sm:h-12 sm:w-[86px]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.thumbnail}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                      {durationLabel && (
                        <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-0.5 text-[9px] font-bold tabular-nums text-white">
                          {durationLabel}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate text-xs font-bold text-[#1A1A1A] sm:text-sm">
                        {item.title}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] font-medium text-[#5F5C57]">
                        <span className="truncate">{item.author}</span>
                        {isOverCap && (
                          <span className="shrink-0 rounded-full bg-[#E8481C]/12 px-1.5 py-0.5 text-[9px] font-bold text-[#C93A12]">
                            Plays 7m cap
                          </span>
                        )}
                      </div>
                    </div>

                    {isPlaying ? (
                      <span
                        title={
                          nowPlayingLive
                            ? "Currently playing on the soundbar"
                            : "Loaded on the soundbar — click Start Soundbar Session to play"
                        }
                        className={`neu-in-sm shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold ${
                          nowPlayingLive ? "text-[#16A34A]" : "text-[#5F5C57]"
                        }`}
                      >
                        {nowPlayingLive ? "Playing" : "Loaded"}
                      </span>
                    ) : isQueued ? (
                      <span className="neu-in-sm inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-[#16A34A]">
                        <Check className="h-3 w-3" />
                        Added
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isAdding || addingId !== null || slotsFull}
                        onClick={() => void handleAddVideo(item.videoId)}
                        className="neu-btn-accent inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {isAdding ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" />
                            Add
                          </>
                        )}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* No Results */}
          {showResultsArea &&
            !loading &&
            hasSearched &&
            !searchError &&
            results.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                <Search className="h-6 w-6 text-[#8D8A85]" />
                <p className="text-sm font-bold text-[#1A1A1A]">
                  No playable videos found
                </p>
                <p className="text-xs font-medium text-[#5F5C57]">
                  Try another song title or paste the YouTube link directly.
                </p>
              </div>
            )}

          {/* Empty State + Recent Searches */}
          {!detectedVideoId && query.trim().length < 2 && (
            <div className="flex flex-col items-center justify-center gap-4 py-8 text-center">
              <div className="neu-in-sm flex h-12 w-12 items-center justify-center rounded-full text-[#E8481C]">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#1A1A1A]">
                  Search any song on YouTube
                </p>
                <p className="max-w-xs text-xs font-medium text-[#5F5C57]">
                  Type a song name, movie, or artist — click{" "}
                  <strong className="text-[#1A1A1A]">+ Add</strong> to drop it
                  straight into the queue.
                </p>
              </div>

              {recentSearches.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#8D8A85]">
                    <Clock className="h-3 w-3" /> Recent
                  </span>
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => {
                        setQuery(term);
                        void runSearch(term);
                      }}
                      className="neu-btn rounded-full px-3 py-1 text-xs font-semibold text-[#5F5C57]"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Hint */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#B8B5AF]/30 pt-2.5 text-[10px] font-medium text-[#8D8A85]">
          <span className="truncate">
            Fair Turns: 1 song per round
            {searchSource === "fallback"
              ? " · Using backup search"
              : " · Embeddable videos only"}
          </span>
          <span className="shrink-0 whitespace-nowrap">
            Press{" "}
            <kbd className="neu-r-sm inline-block rounded px-1.5 py-0.5 text-[9px] font-bold text-[#1A1A1A]">
              Esc
            </kbd>{" "}
            to close
          </span>
        </div>
      </div>
    </div>
  );
}
