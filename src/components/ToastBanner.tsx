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

  const iconColor =
    toast.tone === "warning"
      ? "text-[#E8481C]"
      : toast.tone === "success"
      ? "text-[#16A34A]"
      : "text-[#5F5C57]";

  const Icon =
    toast.tone === "warning"
      ? AlertTriangle
      : toast.tone === "success"
      ? CheckCircle2
      : Info;

  return (
    <div
      role="status"
      className="neu-toast-in neu-r-md fixed bottom-5 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md min-w-0 items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs font-semibold text-[#1A1A1A] ring-1 ring-[#B8B5AF]/35 sm:rounded-full"
    >
      <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />
      <span className="min-w-0 flex-1 break-words">{toast.message}</span>
      <button
        type="button"
        onClick={() => setDismissedId(toast.id)}
        aria-label="Dismiss notification"
        className="neu-btn flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#5F5C57]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

