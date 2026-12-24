import { NextResponse } from "next/server";
import { getPublicProfiles } from "@/lib/team";

export async function GET() {
  return NextResponse.json(
    { profiles: getPublicProfiles() },
    { headers: { "Cache-Control": "no-store" } }
  );
}

