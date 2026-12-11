import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

// Sends a password-reset email. The answer is the same whether or not the email exists,
// so the form cannot be used to find out who has an account.
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email) return NextResponse.json({ error: "Enter the email you signed up with." }, { status: 400 });
    const supabase = await createSupabaseServerClient();
    const siteOrigin = process.env.APP_URL
      || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : new URL(request.url).origin);
    const callbackUrl = new URL("/auth/callback", siteOrigin);
    callbackUrl.searchParams.set("next", "/reset-password");
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: callbackUrl.toString() });
    return NextResponse.json({ sent: true });
  } catch {
    return NextResponse.json({ error: "Unable to send the reset email. Try again in a moment." }, { status: 500 });
  }
}
