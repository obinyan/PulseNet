import { NextResponse } from "next/server";
import { loadBillingAdmin, requirePlatform, runBillingAdmin } from "@/lib/adminData";
import { adminFailed } from "@/lib/adminRoute";
import { DEMO_MODE, getDemoBillingAdmin } from "@/lib/demo";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

// PulseNet's own plans and billing settings (trial, grace period, online fee, bank details).
export async function GET() {
  try {
    const db = await createSupabaseServerClient();
    await requirePlatform(db);
    return NextResponse.json(DEMO_MODE ? getDemoBillingAdmin() : await loadBillingAdmin(db), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return adminFailed(error, "Could not load billing."); }
}

// { action, ... } — savePlan, togglePlan, saveSettings, markPaid, voidInvoice, extend, setPlan. Super admin only.
export async function POST(request: Request) {
  try {
    const { action, ...rest } = await request.json();
    const db = await createSupabaseServerClient();
    if (DEMO_MODE) {
      await requirePlatform(db, true);
      const d = getDemoBillingAdmin();
      if (action === "saveSettings") Object.assign(d.settings, { trialDays: Number(rest.trialDays), graceDays: Number(rest.graceDays), onlineFeePercent: Number(rest.onlineFeePercent), bankDetails: String(rest.bankDetails || "") });
      if (action === "togglePlan") d.plans = d.plans.map((p) => (p.id === rest.id ? { ...p, active: Boolean(rest.active) } : p));
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json(await runBillingAdmin(db, action, rest));
  } catch (error) { return adminFailed(error, "Could not save."); }
}
