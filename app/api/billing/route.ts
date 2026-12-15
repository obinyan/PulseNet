import { NextResponse } from "next/server";
import { choosePlan, loadMyBilling } from "@/lib/operatorData";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

function failed(error: unknown) {
  const status = (error as { status?: number }).status || 400;
  return NextResponse.json({ error: error instanceof Error ? error.message : "Something went wrong." }, { status });
}

// The business's PulseNet subscription: where it stands, plans to choose from, invoices.
export async function GET() {
  try {
    return NextResponse.json(await loadMyBilling(await createSupabaseServerClient()), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failed(error); }
}

// { planId, cycle } — the owner chooses a plan; an invoice is created to pay.
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const db = await createSupabaseServerClient();
    const result = await choosePlan(db, body.planId, body.cycle);
    return NextResponse.json({ ...result, billing: await loadMyBilling(db) });
  } catch (error) { return failed(error); }
}
