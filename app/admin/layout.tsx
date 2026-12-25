import { AdminProvider } from "@/lib/admin-store";
import { AdminShell } from "@/components/admin/AdminShell";
import { AdminGate } from "@/components/admin/AdminGate";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase-server";

export const metadata = { title: "PulseNet Admin" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) return <AdminGate>{children}</AdminGate>;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <AdminGate>{children}</AdminGate>;
  const { data: profile } = await supabase.from("profiles").select("role,status").eq("id", user.id).maybeSingle();
  if ((profile?.role !== "super_admin" && profile?.role !== "support") || profile.status !== "active") return <AdminGate>{children}</AdminGate>;
  return <AdminProvider role={profile.role}><AdminShell>{children}</AdminShell></AdminProvider>;
}
