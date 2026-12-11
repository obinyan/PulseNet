import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = request.nextUrl.searchParams.get("next");
  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && next === "/reset-password") {
      // Password reset: keep the recovery session so the new password can be saved.
      return NextResponse.redirect(new URL("/reset-password", request.url));
    }
    if (!error) {
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/login?verified=1", request.url));
    }
  }
  if (next === "/reset-password") return NextResponse.redirect(new URL("/forgot-password?expired=1", request.url));
  return NextResponse.redirect(new URL("/login?error=confirmation", request.url));
}
