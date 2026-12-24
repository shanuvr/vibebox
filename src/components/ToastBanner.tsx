"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import type { ToastMessage } from "@/lib/types";

interface ToastBannerProps {
  toast: ToastMessage | null;
}

export function ToastBanner({ toast }: ToastBannerProps) {
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  useEffect(() => {
    if (!toast || dismissedId === toast.id) return;
    const timer = window.setTimeout(() => {
      setDismissedId(toast.id);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [toast, dismissedId]);

  if (!toast || dismissedId === toast.id) {
    return null;
  }

  const toneClasses =
    toast.tone === "warning"
      ? "border-amber-500/40 bg-amber-500/15 text-amber-100"
      : toast.tone === "success"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-100"
      : "border-sky-500/40 bg-sky-500/15 text-sky-100";

  const Icon =
    toast.tone === "warning"
      ? AlertTriangle
      : toast.tone === "success"
      ? CheckCircle2
      : Info;

  return (
    <div
      role="status"
      className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${toneClasses}`}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="flex-1">{toast.message}</span>
      <button
        type="button"
        onClick={() => setDismissedId(toast.id)}
        aria-label="Dismiss notification"
        className="rounded p-0.5 opacity-70 transition hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

