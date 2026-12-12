import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { DEFAULT_SETTINGS } from "@/lib/storeTypes";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PortalPlan = { id: string; name: string; price_kobo: number; duration_value: number; duration_unit: string; speed_mbps: number | null; data_cap_gb: number | null };

// Public: the business name, look and active plans for one router's customer login page.
export async function GET(_request: Request, { params }: { params: { routerKey: string } }) {
  if (!UUID.test(params.routerKey)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    const db = await createSupabaseServerClient();
    const { data, error } = await db.rpc("portal_config", { p_router: params.routerKey });
    if (error || !data) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const { logoPath, faviconPath: _favicon, ...raw } = (data.branding || {}) as Record<string, unknown>;
    const branding = { ...DEFAULT_SETTINGS.branding, ...raw, logo: (logoPath as string | null) ?? null, favicon: null };
    const plans = ((data.plans || []) as PortalPlan[]).map((p) => ({
      id: p.id, name: p.name, price: p.price_kobo / 100, duration: p.duration_value, unit: p.duration_unit === "hours" ? "hours" : "days",
      speed: p.speed_mbps ?? 0, dataGb: p.data_cap_gb, devices: 1, active: true,
    }));
    return NextResponse.json({ branding, plans }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
