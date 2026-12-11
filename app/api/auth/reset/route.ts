import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

// Sets a new password for the person who opened the reset link (they arrive with a recovery session).
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const password = typeof body.password === "string" ? body.password : "";
    if (password.length < 8) return NextResponse.json({ error: "Use a password of at least 8 characters." }, { status: 400 });
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "This reset link has expired. Request a new one." }, { status: 401 });
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await supabase.auth.signOut();
    return NextResponse.json({ updated: true });
  } catch {
    return NextResponse.json({ error: "Unable to update the password." }, { status: 500 });
  }
}
