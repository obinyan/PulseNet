"use client";
import { useEffect, useState } from "react";
import { Card } from "@/components/Cards";
import { FormField, ToggleRow } from "@/components/ui";
import { useStore } from "@/lib/store";

function device() {
  const ua = navigator.userAgent;
  const b = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const o = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "device";
  return `${b} on ${o}`;
}

export function Security() {
  const { resetAll, mode } = useStore();
  const [dev, setDev] = useState("");
  const [typed, setTyped] = useState("");
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setDev(device()), []);
  const cols = "1.4fr 1.2fr .8fr";
  const real = mode === "server";

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault(); setPwMsg(null);
    if (pw.next.length < 8) return setPwMsg({ ok: false, text: "Use at least 8 characters for the new password." });
    if (pw.next !== pw.confirm) return setPwMsg({ ok: false, text: "The new passwords don’t match." });
    setBusy(true);
    try {
      const res = await fetch("/api/auth/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current: pw.current, password: pw.next }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not change the password.");
      setPw({ current: "", next: "", confirm: "" });
      setPwMsg({ ok: true, text: "Password updated." });
    } catch (err) {
      setPwMsg({ ok: false, text: (err as Error).message });
    } finally { setBusy(false); }
  };
  const signOutEverywhere = async () => {
    if (!confirm("Sign out on every device, including this one?")) return;
    await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope: "global" }) }).catch(() => {});
    window.location.assign("/login");
  };

  return (
    <div className="grid g21 stack" style={{ alignItems: "start" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <Card title="Change password">
          <form className="fcol" onSubmit={changePassword}>
            <FormField label="Current password"><input className="fi" type="password" autoComplete="current-password" disabled={!real} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} style={{ opacity: real ? 1 : 0.6 }} /></FormField>
            <FormField label="New password"><input className="fi" type="password" autoComplete="new-password" disabled={!real} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} style={{ opacity: real ? 1 : 0.6 }} /></FormField>
            <FormField label="Confirm new password"><input className="fi" type="password" autoComplete="new-password" disabled={!real} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} style={{ opacity: real ? 1 : 0.6 }} /></FormField>
            {pwMsg && <p role={pwMsg.ok ? "status" : "alert"} style={{ margin: 0, fontSize: 13, color: pwMsg.ok ? "#9df0c4" : "#ffb3c1" }}>{pwMsg.text}</p>}
            <button className="btn inline" type="submit" disabled={!real || busy} style={{ opacity: real ? 1 : 0.6 }}>{busy ? "Updating…" : "Update password"}</button>
            {!real && <p className="muted" style={{ fontSize: 12, margin: 0 }}>Not available in the demo.</p>}
          </form>
        </Card>
        <Card title="Where you are logged in">
          <div className="scroll"><div style={{ minWidth: 380 }}>
            <div className="tb h" style={{ gridTemplateColumns: cols }}><div>Device</div><div>Status</div><div /></div>
            <div className="tb" style={{ gridTemplateColumns: cols }}><div><b>{dev || "This device"}</b></div><div><span className="pill">This device</span></div><div /></div>
          </div></div>
          <button className="btn ghost" disabled={!real} onClick={signOutEverywhere} style={{ opacity: real ? 1 : 0.6, marginTop: 12 }}>Sign out of all devices</button>
        </Card>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <Card title="Two-factor">
          <ToggleRow title="Two-factor authentication" hint="Ask for an authenticator code when logging in" on={false} onChange={() => {}} disabled />
          <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>Coming soon.</p>
        </Card>
        {real ? (
          <Card title="Close your account">
            <p className="muted" style={{ fontSize: 14, margin: 0 }}>To close your PulseNet account and delete your business data, contact PulseNet support. We confirm with the account owner before anything is deleted.</p>
          </Card>
        ) : (
          <Card title="Delete all data">
            <p className="muted" style={{ fontSize: 14, marginTop: 0 }}>Removes the routers, plans, vouchers, agents, team and settings saved in this browser. This cannot be undone. Type DELETE to confirm.</p>
            <input className="fi" aria-label="Type DELETE to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} />
            <button className="btn" disabled={typed !== "DELETE"} style={{ marginTop: 12, opacity: typed === "DELETE" ? 1 : 0.6, background: "rgba(255,120,140,.4)", color: "#fff", borderColor: "rgba(255,160,175,.6)" }} onClick={() => { resetAll(); setTyped(""); }}>Delete all data</button>
          </Card>
        )}
      </div>
    </div>
  );
}
