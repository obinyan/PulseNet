import { NextResponse } from "next/server";
import { adminSearch, requirePlatform } from "@/lib/adminData";
import { adminFailed } from "@/lib/adminRoute";
import { DEMO_MODE, demoSearch } from "@/lib/demo";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// Support search: businesses, people, invites, vouchers, payments and routers. ?q=
export async function GET(request: Request) {
  try {
    const q = new URL(request.url).searchParams.get("q") || "";
    const db = await createSupabaseServerClient();
    await requirePlatform(db);
    return NextResponse.json(DEMO_MODE ? demoSearch(q) : await adminSearch(db, q), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return adminFailed(error, "Search failed.");
  }
}
