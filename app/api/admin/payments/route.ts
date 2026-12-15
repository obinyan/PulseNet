import { NextResponse } from "next/server";
import { loadPaymentsOverview, requirePlatform } from "@/lib/adminData";
import { adminFailed } from "@/lib/adminRoute";
import { DEMO_MODE, demoPaymentsOverview } from "@/lib/demo";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// Money across PulseNet: customer payments to businesses, and businesses' payments to PulseNet.
export async function GET() {
  try {
    const db = await createSupabaseServerClient();
    await requirePlatform(db);
    return NextResponse.json(DEMO_MODE ? demoPaymentsOverview() : await loadPaymentsOverview(db), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return adminFailed(error, "Could not load payments.");
  }
}
