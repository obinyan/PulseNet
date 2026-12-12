import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { loadOperatorData, runOperatorAction } from "@/lib/operatorData";

export const dynamic = "force-dynamic";

const errorResponse = (error: unknown) => {
  const e = error as { message?: string; status?: number };
  return NextResponse.json({ error: e?.message || "Something went wrong." }, { status: e?.status || 500 });
};

// GET /api/data — everything the hotspot dashboard shows, for the signed-in business.
export async function GET() {
  try {
    const db = await createSupabaseServerClient();
    return NextResponse.json(await loadOperatorData(db), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

// POST /api/data — one change: { action, ...details }.
export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (!body || typeof body.action !== "string") return NextResponse.json({ error: "Missing action." }, { status: 400 });
    const db = await createSupabaseServerClient();
    return NextResponse.json(await runOperatorAction(db, body.action, body));
  } catch (error) {
    return errorResponse(error);
  }
}
