"use client";
// Shown when nobody is signed in with a PulseNet staff account. Only the admin sign-in page
// (/admin) can open; any other admin page sends the visitor back to it, because those pages
// need the staff data that AdminProvider gives them.
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

export function AdminGate({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const signInPage = path === "/admin";
  useEffect(() => { if (!signInPage) router.replace("/admin"); }, [signInPage, router]);
  return signInPage ? <>{children}</> : null;
}
