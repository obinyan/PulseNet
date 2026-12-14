import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

// Email links (password reset, sign-up confirmation) can arrive as #access_token=… on any page.
// The page sends the tokens here so the server can set the sign-in cookies.
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const access = typeof body.access_token === "string" ? body.access_token : "";
    const refresh = typeof body.refresh_token === "string" ? body.refresh_token : "";
    const type = typeof body.type === "string" ? body.type : "";
    if (!access || !refresh) return NextResponse.json({ error: "This link is incomplete." }, { status: 400 });
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.setSession({ access_token: access, refresh_token: refresh });
    if (error) return NextResponse.json({ error: "This link has expired. Request a new one.", next: type === "recovery" ? "/forgot-password?expired=1" : "/login?error=confirmation" }, { status: 400 });
    if (type === "recovery") return NextResponse.json({ next: "/reset-password" });
    // Sign-up confirmation and other links: confirm, then sign in normally.
    await supabase.auth.signOut();
    return NextResponse.json({ next: "/login?verified=1" });
  } catch {
    return NextResponse.json({ error: "Something went wrong with this link.", next: "/login" }, { status: 500 });
  }
}
