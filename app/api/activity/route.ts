import { NextResponse } from "next/server";
import { loadActivity } from "@/lib/adminData";
import { adminFailed } from "@/lib/adminRoute";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// A business owner's own activity log. Row-level security limits it to their business,
// and to owners only; staff and agents get an empty list.
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const db = await createSupabaseServerClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    const { data: me } = await db.from("profiles").select("role,status").eq("id", user.id).maybeSingle();
    if (me?.role !== "owner" || me.status !== "active") return NextResponse.json({ error: "Only the business owner can see the activity log." }, { status: 403 });
    const result = await loadActivity(db, { group: url.searchParams.get("group"), before: Number(url.searchParams.get("before")) || null });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return adminFailed(error, "Could not load the activity log.");
  }
}
