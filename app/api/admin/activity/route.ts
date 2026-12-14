import { NextResponse } from "next/server";
import { loadActivity, requirePlatform } from "@/lib/adminData";
import { adminFailed } from "@/lib/adminRoute";
import { ACTIVITY_GROUPS } from "@/lib/activityLabels";
import { DEMO_MODE, demoActivity } from "@/lib/demo";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// The platform-wide activity log, newest first. ?business=&group=&before=
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const operator = url.searchParams.get("business");
    const group = url.searchParams.get("group");
    const before = Number(url.searchParams.get("before")) || null;
    const db = await createSupabaseServerClient();
    await requirePlatform(db);
    if (DEMO_MODE) {
      const g = ACTIVITY_GROUPS.find((x) => x.id === group);
      const entries = demoActivity(operator).filter((e) => !g || g.actions.includes(e.action)).filter((e) => !before || Number(e.id) < before);
      return NextResponse.json({ entries, more: false });
    }
    return NextResponse.json(await loadActivity(db, { operator, group, before }), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return adminFailed(error, "Could not load the activity log.");
  }
}
