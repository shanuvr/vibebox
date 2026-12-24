"use client";

import { useState } from "react";
import type { PublicProfile } from "@/lib/types";

type AvatarSize = "sm" | "md" | "lg";

interface MemberAvatarProps {
  profile: Pick<PublicProfile, "id" | "name" | "avatar" | "photoUrl">;
  size?: AvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, { box: string; emoji: string }> = {
  sm: { box: "h-5 w-5", emoji: "text-[11px]" },
  md: { box: "h-8 w-8 sm:h-10 sm:w-10", emoji: "text-sm sm:text-base" },
  lg: { box: "h-20 w-20", emoji: "text-3xl" },
};

export function MemberAvatar({
  profile,
  size = "md",
  className = "",
}: MemberAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const { box, emoji } = SIZE_CLASSES[size];
  const showPhoto = Boolean(profile.photoUrl) && !imgFailed;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#EBEAE8] ${box} ${className}`}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={profile.photoUrl}
          alt={profile.name}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <span className={`leading-none ${emoji}`} aria-hidden="true">
          {profile.avatar}
        </span>
      )}
    </span>
  );
}
