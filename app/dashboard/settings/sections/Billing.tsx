"use client";
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/Cards";
import { Empty } from "@/components/ui";
import { billingHeadline, EFFECTIVE_LABEL, sampleBilling, type MyBilling } from "@/lib/billing";
import { money } from "@/lib/format";
import { useStore } from "@/lib/store";

const day = (t: number | null) => (t ? new Date(t).toLocaleDateString("en-NG", { dateStyle: "medium" }) : "—");
const INVOICE: Record<string, string> = { open: "Unpaid", paid: "Paid", void: "Cancelled" };

function Usage({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : Math.min(100, used * 4);
  return (
    <div style={{ margin: "12px 0" }}>
      <div className="row" style={{ fontSize: 13, marginBottom: 4 }}><span>{label}</span><span className="muted">{used} of {limit ?? "unlimited"}</span></div>
      <div className="bar"><i style={{ width: `${pct}%`, background: limit && used >= limit ? "rgba(255,160,175,.9)" : undefined }} /></div>
    </div>
  );
}

// The business's PulseNet subscription: trial, plan, limits, choosing a plan and paying.
export function Billing() {
  const { mode, role } = useStore();
  const real = mode === "server";
  const [b, setB] = useState<MyBilling | null>(null);
  const [error, setError] = useState("");
  const [cycle, setCycle] = useState<"monthly" | "yearly">("monthly");
  const [busy, setBusy] = useState("");
  const owner = !real || role === "owner";

  const load = useCallback(async () => {
    if (!real) { setB(sampleBilling()); return; }
    try {
      const res = await fetch("/api/billing", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not load billing.");
      setB(body); setError("");
    } catch (e) { setError((e as Error).message); }
  }, [real]);
  useEffect(() => { load(); }, [load]);

  const choose = async (planId: string, name: string) => {
    if (!confirm(`Choose ${name}, paid ${cycle}? An invoice will be created for you to pay.`)) return;
    if (!real) { setError("This is the demo. In a real account an invoice would be created now."); return; }
    setBusy(planId); setError("");
    try {
      const res = await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId, cycle }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not choose the plan.");
      setB(body.billing);
      setTimeout(() => document.getElementById("billing-pay")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };

  if (!b) return error ? <p className="err" role="alert">{error}</p> : <p className="muted">Loading billing…</p>;
  const open = b.invoices.find((i) => i.status === "open");
  const openPlan = open ? b.plans.find((p) => p.id === open.planId) : null;
  const tone = b.effective === "locked" ? "bill-locked" : b.effective === "due" ? "bill-due" : "";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {error && <p className="err" role="alert" style={{ margin: 0 }}>{error}</p>}
      <div className="grid g21 stack" style={{ alignItems: "start" }}>
        <Card title="Your subscription">
          <div className={`bill-status ${tone}`}>
            <span className="pill">{EFFECTIVE_LABEL[b.effective]}</span>
            <b>{billingHeadline(b)}</b>
            {b.effective === "locked" && <span>Your customers can still log in to the Wi-Fi. Changes in the dashboard are paused until you pay.</span>}
            {b.effective === "trial" && <span>During the trial you have everything in {b.plan?.name || "Growth"}. Choose a plan before it ends to keep making changes.</span>}
          </div>
          <Usage label="Routers" used={b.usage.routers} limit={b.plan?.routers ?? null} />
          <Usage label="Team logins" used={b.usage.team} limit={b.plan?.team ?? null} />
          <Usage label="Agents" used={b.usage.agents} limit={b.plan?.agents ?? null} />
        </Card>
        <div id="billing-pay">
          <Card title="How to pay">
            {open ? (
              <>
                <div className="pline"><span className="muted">Invoice</span><b>{open.number}</b></div>
                <div className="pline"><span className="muted">Amount</span><b>{money(open.amount)}</b></div>
                <div className="pline"><span className="muted">For</span><span>{openPlan?.name || "Plan"}, {open.cycle === "yearly" ? "1 year" : "1 month"}</span></div>
                <p style={{ fontSize: 13, margin: "12px 0 6px" }}>Pay by bank transfer and use <b>{open.number}</b> as the payment reference:</p>
                <p className="bill-bank">{b.bankDetails || "PulseNet will send you the bank details."}</p>
                <p className="muted" style={{ fontSize: 12, margin: 0 }}>Your plan starts as soon as PulseNet confirms the payment. Card payment is coming soon.</p>
              </>
            ) : (
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>{owner ? "Choose a plan below. You will get an invoice and payment details here." : "Only the business owner can choose a plan."}</p>
            )}
          </Card>
        </div>
      </div>

      <Card title="PulseNet plans">
        <div className="chips" role="group" aria-label="Billing period" style={{ marginBottom: 14 }}>
          <button className={`chip ${cycle === "monthly" ? "on" : ""}`} aria-pressed={cycle === "monthly"} onClick={() => setCycle("monthly")}>Monthly</button>
          <button className={`chip ${cycle === "yearly" ? "on" : ""}`} aria-pressed={cycle === "yearly"} onClick={() => setCycle("yearly")}>Yearly, 2 months free</button>
        </div>
        <div className="bill-plans">
          {b.plans.map((p) => {
            const current = b.plan?.id === p.id && b.effective !== "trial";
            const price = cycle === "yearly" ? p.yearlyPrice ?? p.price * 10 : p.price;
            return (
              <div className={`bill-plan ${current ? "on" : ""}`} key={p.id}>
                <div className="row"><b style={{ fontSize: 17 }}>{p.name}</b>{current && <span className="pill">Current</span>}</div>
                <div className="bill-price">{money(price)}<span className="muted"> / {cycle === "yearly" ? "year" : "month"}</span></div>
                <div className="pline"><span className="muted">Routers</span><span>{p.routers ?? "Unlimited"}</span></div>
                <div className="pline"><span className="muted">Team logins</span><span>{p.team ?? "Unlimited"}</span></div>
                <div className="pline"><span className="muted">Agents</span><span>{p.agents ?? "Unlimited"}</span></div>
                <ul className="bill-features">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
                {owner && <button className="btn" disabled={!!busy} onClick={() => choose(p.id, p.name)}>{busy === p.id ? "Creating invoice…" : open?.planId === p.id && open.cycle === cycle ? "Invoice sent" : current ? "Renew" : `Choose ${p.name}`}</button>}
              </div>
            );
          })}
          <div className="bill-plan">
            <b style={{ fontSize: 17 }}>Enterprise</b>
            <div className="bill-price" style={{ fontSize: 20 }}>Let’s talk</div>
            <p className="muted" style={{ fontSize: 13 }}>More than 30 routers, your own server, setup help or custom work. Price agreed with PulseNet.</p>
            <a className="btn ghost" style={{ display: "grid", placeItems: "center", textDecoration: "none", marginTop: "auto" }} href="mailto:plugnetwebenterprise@gmail.com?subject=PulseNet%20Enterprise">Contact PulseNet</a>
          </div>
        </div>
      </Card>

      {owner && (
        <Card title="Invoices">
          {b.invoices.length === 0 ? <Empty>No invoices yet.</Empty> : (
            <div className="scroll"><div style={{ minWidth: 460 }}>
              <div className="tb h" style={{ gridTemplateColumns: "1.2fr 1fr 1fr 1fr" }}><div>Invoice</div><div>Amount</div><div>Status</div><div>Date</div></div>
              {b.invoices.map((i) => (
                <div className="tb" key={i.id} style={{ gridTemplateColumns: "1.2fr 1fr 1fr 1fr" }}>
                  <div>{i.number}</div><div>{money(i.amount)}</div><div><span className={`pill inv-${i.status}`}>{INVOICE[i.status]}</span></div><div>{day(i.paidAt || i.issuedAt)}</div>
                </div>
              ))}
            </div></div>
          )}
        </Card>
      )}
    </div>
  );
}
