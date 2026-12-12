"use client";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { dur, money } from "@/lib/format";
import { DEFAULT_SETTINGS, type Plan, type Settings } from "@/lib/storeTypes";

const HEX = /^#[0-9a-f]{6}$/i;
type Config = { branding: Settings["branding"]; plans: Plan[] };

// Messages MikroTik sends back in $(error) when a login fails.
function routerError(raw: string) {
  const e = raw.toLowerCase();
  if (!e) return "";
  if (e.includes("invalid") || e.includes("reject") || e.includes("password")) return "That code was not accepted. Check it, or it may be used, expired or disabled.";
  if (e.includes("limit") || e.includes("already")) return "This voucher is already in use on another device.";
  if (e.includes("radius") || e.includes("timeout")) return "The login service did not answer. Please try again in a minute.";
  return raw;
}

// A router's link-login-only address must be a plain http(s) URL.
function safeLoginUrl(raw: string | null) {
  if (!raw) return "";
  try { const u = new URL(raw); return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : ""; } catch { return ""; }
}

export function RealPortal() {
  const { routerKey } = useParams<{ routerKey: string }>();
  const q = useSearchParams();
  const loginUrl = safeLoginUrl(q.get("login"));
  const dst = q.get("dst") || "";
  const [config, setConfig] = useState<Config | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "down">("loading");
  const [code, setCode] = useState("");
  const [err, setErr] = useState(routerError(q.get("error") || ""));
  const [sending, setSending] = useState(false);
  const preview = routerKey === "preview";

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        if (preview) {
          // The business owner previewing their own page from Settings.
          const res = await fetch("/api/data", { cache: "no-store" });
          if (!res.ok) throw new Error("missing");
          const body = await res.json();
          if (alive) { setConfig({ branding: body.data.settings.branding, plans: body.data.plans.filter((p: Plan) => p.active) }); setState("ready"); }
          return;
        }
        const res = await fetch(`/api/portal/${encodeURIComponent(routerKey)}`, { cache: "no-store" });
        if (res.status === 404) { if (alive) setState("missing"); return; }
        if (!res.ok) throw new Error("down");
        const body = await res.json();
        if (alive) { setConfig(body); setState("ready"); }
      } catch (error) {
        if (alive) setState((error as Error).message === "missing" ? "missing" : "down");
      }
    };
    load();
    return () => { alive = false; };
  }, [routerKey, preview]);

  const b = config?.branding || DEFAULT_SETTINGS.branding;
  const p = HEX.test(b.primary) ? b.primary : "#3b50c8", a = HEX.test(b.accent) ? b.accent : "#8ea0ff";
  const bg = `linear-gradient(160deg, color-mix(in srgb, ${p} 40%, black), ${p})`;
  const plans = config?.plans || [];

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    const c = code.trim();
    if (!c) { e.preventDefault(); setErr("Enter your voucher code."); return; }
    if (!loginUrl) { e.preventDefault(); setErr(preview ? "This is a preview. Customers log in from the Wi-Fi." : "Connect to this Wi-Fi network first, then open any website to get the login page."); return; }
    setErr(""); setSending(true); // the browser now posts the code to the router
  };

  return (
    <main style={{ minHeight: "100vh", background: bg, padding: "28px 16px", display: "flex", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 440, display: "flex", flexDirection: "column", gap: 16 }}>
        {state === "loading" ? null : state === "missing" ? (
          <section className="glass" style={{ textAlign: "center" }}><h1 style={{ font: "600 22px Inter,sans-serif", margin: "0 0 8px" }}>This hotspot is not set up</h1><p className="muted" style={{ margin: 0 }}>The link is not valid. Ask the owner of this Wi-Fi for help.</p></section>
        ) : state === "down" ? (
          <section className="glass" style={{ textAlign: "center" }}><h1 style={{ font: "600 22px Inter,sans-serif", margin: "0 0 8px" }}>Login is unavailable</h1><p className="muted" style={{ margin: "0 0 14px" }}>We couldn’t load this page. Check your connection and try again.</p><button className="btn inline" onClick={() => window.location.reload()}>Try again</button></section>
        ) : (
          <>
            <header style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 10, paddingTop: 8 }}>
              {b.logo && <img src={b.logo} alt="" style={{ maxWidth: 120, maxHeight: 72, objectFit: "contain" }} />}
              <h1 style={{ font: "700 26px Inter,sans-serif", margin: 0 }}>{b.title || b.businessName || "Welcome"}</h1>
              {b.message && <p className="muted" style={{ margin: 0, fontSize: 15 }}>{b.message}</p>}
            </header>

            <form className="glass" method="post" action={loginUrl || undefined} onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label><span className="lb">Voucher code</span><input className="fi" name="username" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="Enter your voucher code" /></label>
              {/* PulseNet vouchers use the code as both username and password. */}
              <input type="hidden" name="password" value={code.trim()} />
              <input type="hidden" name="dst" value={dst} />
              <input type="hidden" name="popup" value="true" />
              {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
              <button className="btn" type="submit" disabled={sending} style={{ background: a, borderColor: a }}>{sending ? "Connecting…" : b.button || "Connect"}</button>
              {preview && <p className="muted" style={{ fontSize: 12, margin: 0 }}>Preview of your customer login page.</p>}
            </form>

            <section className="glass" aria-label="Buy a plan">
              <h2 style={{ font: "600 16px Inter,sans-serif", margin: "0 0 10px" }}>Or buy a plan</h2>
              {plans.map((x) => (
                <div className="item" key={x.id}>
                  <div><b>{x.name}</b><small>{dur(x.duration, x.unit)} · {x.speed} Mbps{x.dataGb ? ` · ${x.dataGb} GB` : ""}</small></div>
                  <button className="btn inline ghost" disabled style={{ opacity: 0.6, height: 38 }} aria-label={`Buy ${x.name} for ${money(x.price)}`}>{money(x.price)}</button>
                </div>
              ))}
              {plans.length === 0 && <p className="empty">No plans are available yet.</p>}
              {plans.length > 0 && <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>Online payment is not connected yet. Use a voucher for now.</p>}
            </section>
            {b.support && <p className="muted" style={{ textAlign: "center", fontSize: 13, margin: 0 }}>Need help? {b.support}</p>}
          </>
        )}
      </div>
    </main>
  );
}
