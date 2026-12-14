"use client";
import { useEffect } from "react";

/**
 * Supabase email links sometimes return as /#access_token=…&type=recovery (for example, a reset
 * sent from the Supabase dashboard). This finishes the sign-in and opens the right page:
 * "Set a new password" for a reset, the login page for a sign-up confirmation.
 */
export function EmailLinkHandler() {
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const p = new URLSearchParams(hash);
    const error = p.get("error_description") || p.get("error");
    if (error) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      const expired = /expired|invalid/i.test(error);
      window.location.replace(expired ? "/forgot-password?expired=1" : "/login?error=confirmation");
      return;
    }
    const access = p.get("access_token");
    const refresh = p.get("refresh_token");
    if (!access || !refresh) return;
    // Take the tokens out of the address bar straight away.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: access, refresh_token: refresh, type: p.get("type") || "" }),
    })
      .then((r) => r.json())
      .then((b) => window.location.replace(b.next || "/login"))
      .catch(() => window.location.replace("/login"));
  }, []);
  return null;
}
