import { NextResponse } from "next/server";
import { AdminError, requirePlatform } from "@/lib/adminData";
import { adminFailed } from "@/lib/adminRoute";
import { DEMO_MODE } from "@/lib/demo";
import { createSupabaseServerClient } from "@/lib/supabase-server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Support actions. { action: "password_reset", email, businessId? }
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const db = await createSupabaseServerClient();
    await requirePlatform(db);
    if (body.action !== "password_reset") throw new AdminError("Unknown support action.", 400);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new AdminError("This person has no valid email address.", 400);
    if (DEMO_MODE) return NextResponse.json({ sent: true });
    const origin = process.env.APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : new URL(request.url).origin);
    const callback = new URL("/auth/callback", origin);
    callback.searchParams.set("next", "/reset-password");
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: callback.toString() });
    if (error) throw new AdminError(error.message, 400);
    const operator = typeof body.businessId === "string" && UUID.test(body.businessId) ? body.businessId : null;
    await db.rpc("log_admin_action", { p_operator: operator, p_action: "support.password_reset", p_details: { email } });
    return NextResponse.json({ sent: true });
  } catch (error) {
    return adminFailed(error, "Could not send the reset email.");
  }
}
