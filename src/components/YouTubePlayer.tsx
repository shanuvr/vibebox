"use client";

import { useEffect, useRef, useState } from "react";

export type YTStatus =
  | "idle"
  | "unstarted"
  | "buffering"
  | "playing"
  | "paused"
  | "ended"
  | "cued"
  | "error";

export interface YouTubePlayerProps {
  videoId: string | null;
  isPaused: boolean;
  isMuted: boolean;
  volume: number;
  maxDurationSec?: number;
  fill?: boolean;
  onStatusChange?: (status: YTStatus) => void;
  onPlaying?: (durationSec: number) => void;
  onEnded?: () => void;
  onError?: (errorCode: number, message: string) => void;
  onProgress?: (currentTime: number, durationSec: number) => void;
}

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    config: {
      videoId?: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number; target: YTPlayerInstance }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
    __vibeboxYtApiPromise?: Promise<YTNamespace>;
  }
}

const ERROR_MESSAGES: Record<number, string> = {
  2: "Invalid YouTube video ID.",
  5: "HTML5 player error — cannot play this video.",
  100: "Video not found, removed, or set to private.",
  101: "Video owner disabled embedded playback.",
  150: "Video owner disabled embedded playback.",
};

function mapPlayerState(code: number, ns: YTNamespace): YTStatus {
  if (code === ns.PlayerState.PLAYING) return "playing";
  if (code === ns.PlayerState.PAUSED) return "paused";
  if (code === ns.PlayerState.ENDED) return "ended";
  if (code === ns.PlayerState.BUFFERING) return "buffering";
  if (code === ns.PlayerState.CUED) return "cued";
  return "unstarted";
}

function loadYouTubeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("YouTube API requires a browser."));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (window.__vibeboxYtApiPromise) {
    return window.__vibeboxYtApiPromise;
  }

  window.__vibeboxYtApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReady === "function") previousReady();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error("YouTube IFrame API failed to initialize."));
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        window.__vibeboxYtApiPromise = undefined;
        reject(new Error("Failed to load YouTube IFrame API script."));
      };
      document.head.appendChild(script);
    }
  });

  return window.__vibeboxYtApiPromise;
}

export function YouTubePlayer({
  videoId,
  isPaused,
  isMuted,
  volume,
  maxDurationSec = 420,
  fill = false,
  onStatusChange,
  onPlaying,
  onEnded,
  onError,
  onProgress,
}: YouTubePlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const readyRef = useRef(false);
  const loadedVideoIdRef = useRef<string | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const capTriggeredForRef = useRef<string | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [errorVideoId, setErrorVideoId] = useState<string | null>(null);

  const propsRef = useRef({
    videoId,
    isPaused,
    isMuted,
    volume,
    maxDurationSec,
    onStatusChange,
    onPlaying,
    onEnded,
    onError,
    onProgress,
  });

  useEffect(() => {
    propsRef.current = {
      videoId,
      isPaused,
      isMuted,
      volume,
      maxDurationSec,
      onStatusChange,
      onPlaying,
      onEnded,
      onError,
      onProgress,
    };
  }, [
    videoId,
    isPaused,
    isMuted,
    volume,
    maxDurationSec,
    onStatusChange,
    onPlaying,
    onEnded,
    onError,
    onProgress,
  ]);

  const clearFade = () => {
    if (fadeTimerRef.current !== null) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  };

  // Mount YouTube IFrame Player once (only once a real videoId is provided)
  useEffect(() => {
    if (!videoId || playerRef.current) return;
    let cancelled = false;

    const mountPlayer = async () => {
      try {
        const YT = await loadYouTubeApi();
        if (cancelled || !containerRef.current) return;

        // Create a fresh inner mount element so React never fights the replaced iframe
        containerRef.current.innerHTML = "";
        const mountEl = document.createElement("div");
        containerRef.current.appendChild(mountEl);

        const initialVideoId = videoId;
        loadedVideoIdRef.current = initialVideoId;

        const player = new YT.Player(mountEl, {
          width: "100%",
          height: "100%",
          videoId: initialVideoId,
          playerVars: {
            autoplay: initialVideoId && !propsRef.current.isPaused ? 1 : 0,
            controls: 1,
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              readyRef.current = true;
              const p = event.target;
              p.setVolume(propsRef.current.volume);
              if (propsRef.current.isMuted) {
                p.mute();
              } else {
                p.unMute();
              }

              const targetId = propsRef.current.videoId;
              if (targetId && targetId !== loadedVideoIdRef.current) {
                loadedVideoIdRef.current = targetId;
                capTriggeredForRef.current = null;
                p.loadVideoById(targetId);
              } else if (targetId && !propsRef.current.isPaused) {
                p.playVideo();
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const status = mapPlayerState(event.data, YT);
              propsRef.current.onStatusChange?.(status);

              if (status === "playing") {
                setPlayerError(null);
                try {
                  event.target.setVolume(
                    Math.max(0, Math.min(100, propsRef.current.volume))
                  );
                  if (propsRef.current.isMuted) {
                    event.target.mute();
                  } else {
                    event.target.unMute();
                  }
                } catch {
                  // ignore
                }
                const dur = Number(event.target.getDuration?.() ?? 0);
                propsRef.current.onPlaying?.(Number.isFinite(dur) ? dur : 0);
              } else if (status === "ended") {
                clearFade();
                propsRef.current.onEnded?.();
              }
            },
            onError: (event) => {
              if (cancelled) return;
              clearFade();
              const code = event.data;
              const message =
                ERROR_MESSAGES[code] ?? `YouTube playback error (code ${code}).`;
              setPlayerError(message);
              setErrorVideoId(propsRef.current.videoId);
              propsRef.current.onStatusChange?.("error");
              propsRef.current.onError?.(code, message);
            },
          },
        });

        playerRef.current = player;
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : "Unable to load YouTube player.";
          setPlayerError(message);
          setErrorVideoId(propsRef.current.videoId);
          propsRef.current.onStatusChange?.("error");
          propsRef.current.onError?.(-1, message);
        }
      }
    };

    void mountPlayer();

    return () => {
      cancelled = true;
      readyRef.current = false;
      clearFade();
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore teardown errors if iframe was already removed
      }
      playerRef.current = null;
    };
    // Mount once a videoId first arrives; subsequent changes use loadVideoById
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(videoId)]);

  // Load new videoId when prop changes
  useEffect(() => {
    const player = playerRef.current;
    if (!readyRef.current || !player) return;

    clearFade();
    capTriggeredForRef.current = null;

    if (!videoId) {
      loadedVideoIdRef.current = null;
      try {
        player.pauseVideo();
      } catch {
        // ignore
      }
      propsRef.current.onStatusChange?.("idle");
      return;
    }

    if (loadedVideoIdRef.current !== videoId) {
      loadedVideoIdRef.current = videoId;
      player.setVolume(volume);
      if (isMuted) {
        player.mute();
      } else {
        player.unMute();
      }
      if (isPaused) {
        player.cueVideoById(videoId);
      } else {
        player.loadVideoById(videoId);
      }
    }
  }, [videoId, isMuted, isPaused, volume]);

  // Sync play / pause
  useEffect(() => {
    const player = playerRef.current;
    if (!readyRef.current || !player || !videoId) return;
    try {
      if (isPaused) {
        player.pauseVideo();
      } else {
        player.playVideo();
      }
    } catch {
      // ignore
    }
  }, [isPaused, videoId]);

  // Sync volume & mute
  useEffect(() => {
    const player = playerRef.current;
    if (!readyRef.current || !player) return;
    try {
      player.setVolume(Math.max(0, Math.min(100, volume)));
      if (isMuted) {
        player.mute();
      } else {
        player.unMute();
      }
    } catch {
      // ignore
    }
  }, [volume, isMuted]);

  // Local progress polling + max duration cap with ~1.5s fade-out
  useEffect(() => {
    const interval = window.setInterval(() => {
      const player = playerRef.current;
      if (!readyRef.current || !player || !propsRef.current.videoId) return;

      try {
        const currentTime = Number(player.getCurrentTime?.() ?? 0);
        const durationSec = Number(player.getDuration?.() ?? 0);
        if (Number.isFinite(currentTime) && Number.isFinite(durationSec)) {
          propsRef.current.onProgress?.(currentTime, durationSec);
        }

        const cap = propsRef.current.maxDurationSec;
        const activeId = propsRef.current.videoId;
        if (
          cap > 0 &&
          activeId &&
          currentTime >= cap &&
          capTriggeredForRef.current !== activeId &&
          !propsRef.current.isPaused
        ) {
          capTriggeredForRef.current = activeId;
          clearFade();

          const startVol = player.getVolume?.() ?? propsRef.current.volume;
          const steps = 10;
          let step = 0;

          fadeTimerRef.current = window.setInterval(() => {
            step += 1;
            const nextVol = Math.max(0, Math.round(startVol * (1 - step / steps)));
            try {
              player.setVolume(nextVol);
            } catch {
              // ignore
            }
            if (step >= steps) {
              clearFade();
              propsRef.current.onEnded?.();
            }
          }, 150);
        }
      } catch {
        // Player may briefly be unavailable while switching videos
      }
    }, 500);

    return () => {
      window.clearInterval(interval);
    };
  }, []);

  const visibleError =
    videoId && playerError && errorVideoId === videoId ? playerError : null;

  return (
    <div
      className={`relative overflow-hidden rounded-[20px] bg-black ${
        fill ? "h-full w-full" : "aspect-video w-full"
      }`}
    >
      <div ref={containerRef} className="h-full w-full" />
      {visibleError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[#EBEAE8] px-6 text-center">
          <p className="text-sm font-bold text-[#C93A12]">
            Playback Error
          </p>
          <p className="max-w-md text-xs font-medium text-[#5F5C57]">
            {visibleError}
          </p>
        </div>
      )}
      {!videoId && !visibleError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#EBEAE8] text-sm font-medium text-[#5F5C57]">
          No track selected
        </div>
      )}
    </div>
  );
}

