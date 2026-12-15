"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BarChart } from "@/components/BarChart";
import { Card, Stat } from "@/components/Cards";
import { Empty, PageHead } from "@/components/ui";
import type { PaymentsOverview } from "@/lib/adminData";
import { day, money, when } from "@/lib/format";

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).replace(/_/g, " ") : "");
const METHOD: Record<string, string> = { card: "Card", transfer: "Bank transfer", ussd: "USSD", other: "Other" };
const INVOICE: Record<string, string> = { open: "Unpaid", paid: "Paid", void: "Cancelled" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS.at(Number(iso.slice(5, 7)) - 1)}`;
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

function Biz({ id, name }: { id: string; name: string }) {
  return <Link href={`/admin/operators/${id}`} style={{ color: "inherit", overflowWrap: "anywhere" }}>{name || "Unnamed business"}</Link>;
}

export default function PaymentsPage() {
  const [d, setD] = useState<PaymentsOverview | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"customers" | "pulsenet">("customers");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/payments", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not load payments.");
      setD(body); setError("");
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <PageHead title="Payments" sub="Money moving through PulseNet" />
      <div className="chips" role="tablist" aria-label="Payments" style={{ marginBottom: 16 }}>
        <button role="tab" aria-selected={tab === "customers"} className={`chip ${tab === "customers" ? "on" : ""}`} onClick={() => setTab("customers")}>Customer payments</button>
        <button role="tab" aria-selected={tab === "pulsenet"} className={`chip ${tab === "pulsenet" ? "on" : ""}`} onClick={() => setTab("pulsenet")}>PulseNet income</button>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {!d ? (!error && <p className="muted">Loading payments…</p>) : tab === "customers" ? <Customers d={d.customers} /> : <PulseNetIncome d={d.pulsenet} />}
    </>
  );
}

function Customers({ d }: { d: PaymentsOverview["customers"] }) {
  const change = d.prevMonth > 0 ? (d.month.amount - d.prevMonth) / d.prevMonth : null;
  const methodTotal = Object.values(d.methods).reduce((t, v) => t + v, 0);
  const topMax = Math.max(1, ...d.top.map((t) => t.amount));
  const none = d.month.count === 0 && d.recent.length === 0;
  return (
    <>
      <p className="muted" style={{ margin: "0 0 14px", fontSize: 13 }}>What hotspot customers paid businesses online. The money goes straight to each business; PulseNet only sees the records.</p>
      {none ? (
        <Card title="No customer payments yet"><Empty>Customer payments appear here once online payments are connected on the login page.</Empty></Card>
      ) : (
        <>
          <div className="autofit">
            <Stat label="Today" value={money(d.today.amount)} note={`${d.today.count} ${d.today.count === 1 ? "payment" : "payments"}`} />
            <Stat label="Last 7 days" value={money(d.week.amount)} note={`${d.week.count} payments`} />
            <Stat label="Last 30 days" value={money(d.month.amount)} note={change === null ? `${d.month.count} payments` : `${change >= 0 ? "up" : "down"} ${pct(Math.abs(change))} on the 30 days before`} />
            <Stat label="Failed payments, 30 days" value={pct(d.failRate)} note={`${d.failed30d} failed${d.pending ? ` · ${d.pending} still pending` : ""}`} />
          </div>
          <Card title="Sales per day, last 30 days">
            <BarChart data={d.daily.map((x) => ({ label: short(x.day), value: x.amount }))} format={money} label="Customer sales per day in naira" emptyText="No sales in the last 30 days" />
          </Card>
          <div className="grid g21 stack" style={{ alignItems: "start" }}>
            <Card title="Top businesses, last 30 days">
              {d.top.map((t) => (
                <div key={t.id} className="pay-top">
                  <div className="pline" style={{ borderBottom: 0, paddingBottom: 4 }}><span style={{ minWidth: 0 }}><Biz id={t.id} name={t.name} /> <small className="muted">· {t.count} {t.count === 1 ? "sale" : "sales"}</small></span><b>{money(t.amount)}</b></div>
                  <div className="pay-bar"><span style={{ width: `${(t.amount / topMax) * 100}%` }} /></div>
                </div>
              ))}
              {d.top.length === 0 && <Empty>No sales in the last 30 days.</Empty>}
            </Card>
            <Card title="How customers paid, 30 days">
              {Object.entries(d.methods).sort((a, b) => b[1] - a[1]).map(([m, v]) => (
                <div className="pline" key={m}><span>{METHOD[m] || cap(m)}</span><span>{money(v)} <small className="muted">· {methodTotal ? Math.round((v / methodTotal) * 100) : 0}%</small></span></div>
              ))}
              {methodTotal === 0 && <Empty>No sales in the last 30 days.</Empty>}
              {d.failRate > 0.1 && <p className="pay-warn">More than 1 in 10 payments failed this month. Check the businesses’ payment setup.</p>}
            </Card>
          </div>
          <Card title="Latest payments">
            <div className="scroll"><div style={{ minWidth: 680 }}>
              <div className="tb h" style={{ gridTemplateColumns: "1.4fr 1.6fr 1fr 1fr .9fr 1.3fr" }}><div>Reference</div><div>Business</div><div>Amount</div><div>Method</div><div>Status</div><div>Date</div></div>
              {d.recent.map((p) => (
                <div className="tb" key={p.id} style={{ gridTemplateColumns: "1.4fr 1.6fr 1fr 1fr .9fr 1.3fr" }}>
                  <div style={{ overflowWrap: "anywhere" }}>{p.reference}</div>
                  <div style={{ minWidth: 0 }}><Biz id={p.businessId} name={p.business} /></div>
                  <div>{money(p.amount)}</div><div>{METHOD[p.method] || cap(p.method) || "—"}</div>
                  <div><span className={`pill pay-${p.status}`}>{cap(p.status)}</span></div><div>{when(p.at)}</div>
                </div>
              ))}
            </div></div>
            <p className="muted" style={{ fontSize: 12, margin: "12px 0 0" }}>To check one payment, search its reference on the <Link className="linkbtn" href="/admin/support">Support</Link> page.</p>
          </Card>
        </>
      )}
    </>
  );
}

function PulseNetIncome({ d }: { d: PaymentsOverview["pulsenet"] }) {
  const s = d.byStatus;
  const subs = s.trial + s.active + s.past_due + s.cancelled;
  const unpaid = d.invoices.open;
  return (
    <>
      <p className="muted" style={{ margin: "0 0 14px", fontSize: 13 }}>What businesses pay PulseNet for using the app.</p>
      {subs === 0 && <p className="pay-note">No business has a PulseNet subscription yet. These figures fill in once PulseNet billing is set up.</p>}
      <div className="autofit">
        <Stat label="Monthly income" value={money(d.monthly)} note={`from ${s.active} paying ${s.active === 1 ? "business" : "businesses"}`} />
        <Stat label="Paid in last 30 days" value={money(d.paid30d)} note={unpaid ? `${money(unpaid.amount)} unpaid on ${unpaid.count} ${unpaid.count === 1 ? "invoice" : "invoices"}` : "no unpaid invoices"} />
        <Stat label="On free trial" value={String(s.trial)} note={`${d.trialsEnding.length} ending within 7 days`} />
        <Stat label="Payment overdue" value={String(s.past_due)} note={`${s.cancelled} cancelled · ${d.noSubscription} never subscribed`} />
      </div>
      <div className="grid g21 stack" style={{ alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <Card title="Payment overdue">
            {d.overdue.map((o) => <div className="pline" key={o.id}><span style={{ minWidth: 0 }}><Biz id={o.id} name={o.name} /><small className="muted" style={{ display: "block" }}>{o.plan ? `${o.plan} · ${money(o.amount)}/month` : ""}</small></span><span>due {o.since ? day(o.since) : "—"}</span></div>)}
            {d.overdue.length === 0 && <Empty>No business is behind on payment.</Empty>}
          </Card>
          <Card title="Latest invoices">
            <div className="scroll"><div style={{ minWidth: 520 }}>
              <div className="tb h" style={{ gridTemplateColumns: "1.2fr 1.6fr 1fr 1fr 1.1fr" }}><div>Invoice</div><div>Business</div><div>Amount</div><div>Status</div><div>Issued</div></div>
              {d.recentInvoices.map((i) => (
                <div className="tb" key={i.id} style={{ gridTemplateColumns: "1.2fr 1.6fr 1fr 1fr 1.1fr" }}>
                  <div>{i.number}</div><div style={{ minWidth: 0 }}><Biz id={i.businessId} name={i.business} /></div><div>{money(i.amount)}</div>
                  <div><span className={`pill inv-${i.status}`}>{INVOICE[i.status] || cap(i.status)}</span></div><div>{i.issuedAt ? day(i.issuedAt) : "—"}</div>
                </div>
              ))}
            </div></div>
            {d.recentInvoices.length === 0 && <Empty>No invoices yet.</Empty>}
          </Card>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <Card title="Trials ending soon">
            {d.trialsEnding.map((t) => <div className="pline" key={t.id}><span style={{ minWidth: 0 }}><Biz id={t.id} name={t.name} /></span><span>{t.at && t.at < Date.now() ? "ended" : "ends"} {t.at ? day(t.at) : "—"}</span></div>)}
            {d.trialsEnding.length === 0 && <Empty>No trials end in the next 7 days.</Empty>}
          </Card>
          <Card title="Businesses by plan">
            {d.byPlan.map((p) => <div className="pline" key={p.name}><span>{p.name} <small className="muted">· {money(p.price)}/month</small></span><span>{p.active} paying{p.trial ? ` · ${p.trial} trial` : ""}</span></div>)}
            {d.byPlan.length === 0 && <Empty>No PulseNet plans in the database yet.</Empty>}
          </Card>
        </div>
      </div>
    </>
  );
}
