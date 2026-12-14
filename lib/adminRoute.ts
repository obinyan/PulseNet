import { NextResponse } from "next/server";
import { AdminError } from "./adminData";

/** JSON error answer for admin API routes. */
export function adminFailed(error: unknown, fallback: string) {
  const status = error instanceof AdminError ? error.status : 500;
  return NextResponse.json({ error: error instanceof Error && error.message ? error.message : fallback }, { status });
}
