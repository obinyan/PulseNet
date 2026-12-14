import { NextResponse } from "next/server";
import { AdminError, loadRouterHealth, requirePlatform } from "@/lib/adminData";
import { DEMO_MODE, demoRouterHealth } from "@/lib/demo";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// Every router on the platform, with its business and whether it is online.
export async function GET() {
  try {
    const db = await createSupabaseServerClient();
    await requirePlatform(db);
    const routers = DEMO_MODE ? demoRouterHealth() : await loadRouterHealth(db);
    return NextResponse.json({ routers, at: Date.now() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error instanceof AdminError ? error.status : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load routers." }, { status });
  }
}
