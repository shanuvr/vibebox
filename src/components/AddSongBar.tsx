"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Plus } from "lucide-react";
import { addTrack } from "@/lib/apiClient";

interface AddSongBarProps {
  onAdded?: (info: { title: string; autoStarted: boolean }) => void;
  disabled?: boolean;
}

export function AddSongBar({ onAdded, disabled = false }: AddSongBarProps) {
  const [url, setUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Paste a YouTube link first.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await addTrack({ url: trimmed });
      setUrl("");
      setSuccess(
        res.autoStarted
          ? `Playing now: "${res.track.title}"`
          : `Added to queue: "${res.track.title}"`
      );
      onAdded?.({ title: res.track.title, autoStarted: res.autoStarted });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add track.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4"
    >
      <label htmlFor="yt-url-input" className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
        Add a YouTube Song
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="yt-url-input"
          type="text"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (error) setError(null);
            if (success) setSuccess(null);
          }}
          placeholder="Paste youtube.com/watch?v=... or youtu.be/..."
          disabled={submitting || disabled}
          className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-emerald-500 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={submitting || disabled}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Adding...
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Add Song
            </>
          )}
        </button>
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
      {success && <p className="text-xs text-emerald-400">{success}</p>}
    </form>
  );
}

