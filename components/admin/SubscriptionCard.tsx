"use client";
import { useEffect, useState } from "react";
import { Card } from "@/components/Cards";
import { Empty } from "@/components/ui";
import type { OperatorDetail } from "@/lib/adminData";
import { EFFECTIVE_LABEL, type BillingPlan } from "@/lib/billing";
import { money } from "@/lib/format";

const day = (t: number | null) => (t ? new Date(t).toLocaleDateString("en-NG", { dateStyle: "medium" }) : "—");
const SUB: Record<string, string> = { trial: "Free trial", active: "Active", past_due: "Payment overdue", cancelled: "Cancelled" };
const INVOICE: Record<string, string> = { open: "Unpaid", paid: "Paid", void: "Cancelled" };

async function act(body: Record<string, unknown>) {
  const res = await fetch("/api/admin/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || "Could not save.");
}

// One business's PulseNet subscription, with the PulseNet team's controls (super admin only).
export function SubscriptionCard({ d, canEdit, onChanged }: { d: OperatorDetail; canEdit: boolean; onChanged: () => void }) {
  const s = d.subscription;
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [planId, setPlanId] = useState(s?.planId || "");
  const [status, setStatus] = useState(s?.status || "trial");
  const [days, setDays] = useState("14");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!canEdit) return;
    fetch("/api/admin/billing", { cache: "no-store" }).then((r) => r.json()).then((b) => setPlans(b.plans || [])).catch(() => {});
  }, [canEdit]);
  useEffect(() => { setPlanId(s?.planId || ""); setStatus(s?.status || "trial"); }, [s?.planId, s?.status]);

  const run = async (body: Record<string, unknown>, done: string) => {
    setBusy(true); setMsg("");
    try { await act(body); setMsg(done); onChanged(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const markPaid = (id: string, number: string, amount: number) => {
    const reference = prompt(`Mark ${number} (${money(amount)}) as paid?\nType the bank reference or note (optional):`, "");
    if (reference === null) return;
    run({ action: "markPaid", invoiceId: id, method: "transfer", reference }, `${number} marked paid. The plan is now active.`);
  };

  return (
    <Card title="PulseNet subscription">
      {s ? (
        <>
          <div className="pline"><span className="muted">Standing</span><span className={`pill ${s.effective === "locked" ? "pay-failed" : s.effective === "due" ? "pay-pending" : ""}`}>{EFFECTIVE_LABEL[s.effective]}</span></div>
          <div className="pline"><span className="muted">Plan</span><span>{s.plan || "No plan chosen"}{s.cycle === "yearly" ? ", yearly" : ""}</span></div>
          <div className="pline"><span className="muted">Status</span><span>{SUB[s.status] || s.status}</span></div>
          <div className="pline"><span className="muted">{s.status === "trial" ? "Trial ends" : "Paid until"}</span><span>{day(s.renewsAt)}</span></div>
        </>
      ) : <Empty>No subscription yet.</Empty>}

      {d.invoices.length > 0 && <h3 className="support-sub">Invoices</h3>}
      {d.invoices.map((i) => (
        <div className="pline" key={i.id}>
          <span>{i.number} <small className="muted">· {day(i.issuedAt)}{i.reference ? ` · ${i.reference}` : ""}</small></span>
          <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
            {money(i.amount)} · {INVOICE[i.status] || i.status}
            {canEdit && i.status === "open" && <>
              <button className="linkbtn" disabled={busy} onClick={() => markPaid(i.id, i.number, i.amount)}>Mark paid</button>
              <button className="linkbtn" disabled={busy} onClick={() => { if (confirm(`Cancel invoice ${i.number}?`)) run({ action: "voidInvoice", invoiceId: i.id }, `${i.number} cancelled.`); }}>Cancel</button>
            </>}
          </span>
        </div>
      ))}

      {canEdit && s && (
        <div className="sub-actions">
          <h3 className="support-sub">Change</h3>
          <div className="sub-row">
            <select className="fi" aria-label="Extend by" value={days} onChange={(e) => setDays(e.target.value)}>
              {["7", "14", "30", "90"].map((x) => <option key={x} value={x}>{x} days</option>)}
            </select>
            <button className="btn inline ghost" disabled={busy} onClick={() => run({ action: "extend", operatorId: d.business.id, days: Number(days) }, `${s.status === "trial" ? "Trial" : "Subscription"} extended by ${days} days.`)}>{s.status === "trial" ? "Extend trial" : "Extend"}</button>
          </div>
          <div className="sub-row">
            <select className="fi" aria-label="Plan" value={planId} onChange={(e) => setPlanId(e.target.value)}>
              <option value="">Choose a plan</option>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select className="fi" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(SUB).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button className="btn inline ghost" disabled={busy || !planId} onClick={() => { if (confirm("Change this business's plan and status?")) run({ action: "setPlan", operatorId: d.business.id, planId, status }, "Plan updated."); }}>Save</button>
          </div>
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>Every change is recorded in the activity log.</p>
        </div>
      )}
      {msg && <p className="support-note" role="status">{msg}</p>}
    </Card>
  );
}
