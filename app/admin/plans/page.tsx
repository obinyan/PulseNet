"use client";
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/Cards";
import { Empty, FormField, PageHead } from "@/components/ui";
import { useAdmin } from "@/lib/admin-store";
import type { BillingPlan, PlatformBillingSettings } from "@/lib/billing";
import { money } from "@/lib/format";

const BLANK = { id: "", name: "", price: "", yearlyPrice: "", routers: "", team: "", agents: "", sms: "0", features: "" };
type Form = typeof BLANK;
const lim = (n: number | null) => (n === null ? "Unlimited" : String(n));

async function post(body: Record<string, unknown>) {
  const res = await fetch("/api/admin/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || "Could not save.");
  return out;
}

// PulseNet's own plans and billing settings. Super admins edit; support staff only see this page via the API.
export default function SubscriptionPlans() {
  const { role } = useAdmin();
  const canEdit = role === "super_admin";
  const [plans, setPlans] = useState<BillingPlan[] | null>(null);
  const [settings, setSettings] = useState<PlatformBillingSettings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/billing", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not load plans.");
      setPlans(body.plans); setSettings(body.settings);
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => form && setForm({ ...form, [k]: e.target.value });
  const edit = (p: BillingPlan) => setForm({ id: p.id, name: p.name, price: String(p.price), yearlyPrice: p.yearlyPrice === null ? "" : String(p.yearlyPrice), routers: p.routers === null ? "" : String(p.routers), team: p.team === null ? "" : String(p.team), agents: p.agents === null ? "" : String(p.agents), sms: String(p.sms), features: p.features.join("\n") });

  const savePlan = async (e: React.FormEvent) => {
    e.preventDefault(); if (!form) return; setErr("");
    try { await post({ action: "savePlan", ...form, id: form.id || undefined }); setForm(null); setNote("Plan saved."); load(); } catch (x) { setErr((x as Error).message); }
  };
  const toggle = async (p: BillingPlan) => {
    try { await post({ action: "togglePlan", id: p.id, active: !p.active }); load(); } catch (x) { setErr((x as Error).message); }
  };
  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault(); if (!settings) return; setErr("");
    try { await post({ action: "saveSettings", ...settings }); setNote("Billing settings saved."); load(); } catch (x) { setErr((x as Error).message); }
  };

  return (
    <>
      <PageHead title="Subscription plans" sub="What businesses pay PulseNet" action={canEdit ? <button className="btn inline" onClick={() => setForm({ ...BLANK })}>+ Create plan</button> : undefined} />
      {err && <p className="err" role="alert">{err}</p>}
      {note && <p className="support-note" role="status" style={{ margin: "0 0 16px" }}>{note}</p>}
      {form && (
        <Card title={form.id ? `Edit ${form.name}` : "Create a plan"}>
          <form className="fcol" onSubmit={savePlan}>
            <div className="fgrid">
              <FormField label="Plan name"><input className="fi" value={form.name} onChange={set("name")} /></FormField>
              <FormField label="Price per month (₦)"><input className="fi" type="number" min="0" value={form.price} onChange={set("price")} /></FormField>
              <FormField label="Price per year (₦, empty = 10 months)"><input className="fi" type="number" min="0" value={form.yearlyPrice} onChange={set("yearlyPrice")} /></FormField>
              <FormField label="Routers (empty = unlimited)"><input className="fi" type="number" min="1" value={form.routers} onChange={set("routers")} /></FormField>
              <FormField label="Team logins (empty = unlimited)"><input className="fi" type="number" min="1" value={form.team} onChange={set("team")} /></FormField>
              <FormField label="Agents (empty = unlimited)"><input className="fi" type="number" min="1" value={form.agents} onChange={set("agents")} /></FormField>
              <FormField label="SMS credits per month"><input className="fi" type="number" min="0" value={form.sms} onChange={set("sms")} /></FormField>
            </div>
            <FormField label="What's included (one per line, shown to businesses)"><textarea className="fi" rows={4} value={form.features} onChange={set("features")} style={{ height: "auto", paddingTop: 10 }} /></FormField>
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>Price changes apply to new invoices. Businesses already paid keep their price until they renew.</p>
            <div style={{ display: "flex", gap: 10 }}><button className="btn inline" type="submit">Save plan</button><button className="btn inline ghost" type="button" onClick={() => setForm(null)}>Cancel</button></div>
          </form>
        </Card>
      )}
      {!plans ? (!err && <p className="muted">Loading plans…</p>) : (
        <div className="plans">
          {plans.map((p) => (
            <div className="glass" key={p.id} style={{ opacity: p.active ? 1 : 0.65 }}>
              <div className="row"><span className="ct">{p.name}</span>{canEdit && <button className="sw" role="switch" aria-checked={p.active} aria-label={`${p.name} offered to businesses`} onClick={() => toggle(p)}><i /></button>}</div>
              <div style={{ font: "700 28px Inter,sans-serif", margin: "12px 0 2px" }}>{money(p.price)}<span className="muted" style={{ fontSize: 13, fontWeight: 400 }}> / month</span></div>
              <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>{money(p.yearlyPrice ?? p.price * 10)} / year{p.active ? "" : " · not offered"}</div>
              <div className="pline"><span className="muted">Routers</span><span>{lim(p.routers)}</span></div>
              <div className="pline"><span className="muted">Team logins</span><span>{lim(p.team)}</span></div>
              <div className="pline"><span className="muted">Agents</span><span>{lim(p.agents)}</span></div>
              <div className="pline"><span className="muted">SMS credits</span><span>{p.sms}</span></div>
              {canEdit && <button className="btn inline ghost" style={{ marginTop: 14 }} onClick={() => edit(p)}>Edit</button>}
            </div>
          ))}
        </div>
      )}
      {plans && plans.length === 0 && <Empty>No plans yet. Run 0010_billing.sql in Supabase to add Starter, Growth and Pro.</Empty>}

      {settings && (
        <Card title="Billing settings">
          <form className="fcol" onSubmit={saveSettings}>
            <div className="fgrid">
              <FormField label="Free trial for new businesses (days)"><input className="fi" type="number" min="0" max="90" disabled={!canEdit} value={settings.trialDays} onChange={(e) => setSettings({ ...settings, trialDays: Number(e.target.value) })} /></FormField>
              <FormField label="Grace period after a missed payment (days)"><input className="fi" type="number" min="0" max="60" disabled={!canEdit} value={settings.graceDays} onChange={(e) => setSettings({ ...settings, graceDays: Number(e.target.value) })} /></FormField>
              <FormField label="Trial plan">
                <select className="fi" disabled={!canEdit} value={settings.trialPlanCode} onChange={(e) => setSettings({ ...settings, trialPlanCode: e.target.value })}>
                  {(plans || []).map((p) => <option key={p.id} value={p.code}>{p.name}</option>)}
                </select>
              </FormField>
              <FormField label="Fee on customers' online payments (%)"><input className="fi" type="number" min="0" max="20" step="0.1" disabled={!canEdit} value={settings.onlineFeePercent} onChange={(e) => setSettings({ ...settings, onlineFeePercent: Number(e.target.value) })} /></FormField>
            </div>
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>The online fee is off at 0%. It applies once online payments are connected.</p>
            <FormField label="Bank details shown to businesses for paying invoices"><textarea className="fi" rows={3} disabled={!canEdit} value={settings.bankDetails} onChange={(e) => setSettings({ ...settings, bankDetails: e.target.value })} placeholder="Account name · Bank · Account number" style={{ height: "auto", paddingTop: 10 }} /></FormField>
            {canEdit && <button className="btn inline" type="submit">Save settings</button>}
          </form>
        </Card>
      )}
    </>
  );
}
