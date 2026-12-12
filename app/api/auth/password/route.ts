import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

// Change password while signed in: checks the current password first.
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const current = typeof body.current === "string" ? body.current : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (password.length < 8) return NextResponse.json({ error: "Use at least 8 characters for the new password." }, { status: 400 });
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.email) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    const { error: checkError } = await supabase.auth.signInWithPassword({ email: user.email, password: current });
    if (checkError) return NextResponse.json({ error: "Your current password is not correct." }, { status: 400 });
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ updated: true });
  } catch {
    return NextResponse.json({ error: "Unable to change the password." }, { status: 500 });
  }
}
