import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

// Body { scope: "global" } signs out on every device.
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut(body?.scope === "global" ? { scope: "global" } : undefined);
    if (error) return NextResponse.json({ error: "Unable to sign out. Please try again." }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Unable to sign out. Please try again." }, { status: 500 });
  }
}
