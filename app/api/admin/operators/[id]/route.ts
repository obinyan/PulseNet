import { NextResponse } from "next/server";
import { AdminError, loadOperatorDetail, requirePlatform } from "@/lib/adminData";
import { DEMO_MODE, demoOperatorDetail } from "@/lib/demo";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

function failed(error: unknown, fallback: string) {
  const status = error instanceof AdminError ? error.status : 500;
  return NextResponse.json({ error: error instanceof Error ? error.message : fallback }, { status });
}

// Everything the platform admin needs to see about one business.
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  try {
    const db = await createSupabaseServerClient();
    await requirePlatform(db);
    if (DEMO_MODE) {
      const sample = demoOperatorDetail(params.id);
      return sample ? NextResponse.json(sample) : NextResponse.json({ error: "Business not found." }, { status: 404 });
    }
    return NextResponse.json(await loadOperatorDetail(db, params.id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failed(error, "Could not load this business.");
  }
}

// Suspend or reactivate a business (super admin only).
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const body = await request.json();
    if (body.status !== "active" && body.status !== "suspended") {
      return NextResponse.json({ error: "Choose a valid operator status." }, { status: 400 });
    }
    const db = await createSupabaseServerClient();
    await requirePlatform(db, true);
    const { data, error } = await db.from("operators").update({ status: body.status }).eq("id", params.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Operator not found or update not allowed." }, { status: 404 });
    // Record who did it in the business's activity log (needs 0007_admin_summary.sql).
    if (!DEMO_MODE) await db.rpc("log_admin_action", { p_operator: params.id, p_action: body.status === "suspended" ? "business.suspend" : "business.activate", p_details: {} });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error, "Could not update operator status.");
  }
}
