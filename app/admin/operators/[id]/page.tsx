"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Card, Stat } from "@/components/Cards";
import { Empty } from "@/components/ui";
import { useAdmin } from "@/lib/admin-store";
import type { OperatorDetail } from "@/lib/adminData";
import { day, dur, money, when } from "@/lib/format";

const ROLE: Record<string, string> = { owner: "Owner", staff: "Staff", agent: "Agent" };
const SUB: Record<string, string> = { trial: "Free trial", active: "Active", past_due: "Payment overdue", cancelled: "Cancelled" };
const ACTION: Record<string, string> = {
  "router.create": "Added a router", "vouchers.generate": "Generated vouchers",
  "business.suspend": "PulseNet suspended the business", "business.activate": "PulseNet reactivated the business",
};
const label = (a: string) => ACTION[a] || a.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : "");

function Line({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="pline"><span className="muted">{k}</span><span style={{ overflowWrap: "anywhere", textAlign: "right" }}>{v || "None"}</span></div>;
}

export default function BusinessDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { setStatus } = useAdmin();
  const [d, setD] = useState<OperatorDetail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/operators/${encodeURIComponent(id)}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not load this business.");
      setD(body); setError("");
    } catch (e) { setError((e as Error).message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const toggle = async () => {
    if (!d) return;
    const next = d.business.status === "active" ? "suspended" : "active";
    if (next === "suspended" && !confirm(`Suspend ${d.business.name || "this business"}? Their team will be signed out of the dashboard and their customer login page will stop working.`)) return;
    setBusy(true);
    await setStatus(d.business.id, next);
    await load();
    setBusy(false);
  };

  if (error && !d) return (<><p><Link className="linkbtn" href="/admin/operators">← All operators</Link></p><p className="err" role="alert">{error}</p></>);
  if (!d) return <p className="muted">Loading business…</p>;
  const b = d.business, t = d.totals;
  const vTotal = Object.values(t.vouchers).reduce((x, y) => x + y, 0);

  return (
    <>
      <p style={{ margin: "0 0 10px" }}><Link className="linkbtn" href="/admin/operators">← All operators</Link></p>
      <div className="row page-head biz-head">
        <div style={{ minWidth: 0 }}>
          <h1 style={{ overflowWrap: "anywhere" }}>{b.name || "Unnamed business"}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            <span className="pill" style={{ marginRight: 8 }}>{b.status === "active" ? "Active" : "Suspended"}</span>
            Joined {b.createdAt ? day(b.createdAt) : "—"}
          </p>
        </div>
        <button className="btn inline ghost" disabled={busy} onClick={toggle}>{busy ? "Saving…" : b.status === "active" ? "Suspend business" : "Reactivate business"}</button>
      </div>
      {error && <p className="err" role="alert">{error}</p>}

      <div className="autofit">
        <Stat label="Revenue, last 30 days" value={money(t.revenue30d)} note={`${money(t.revenueTotal)} all time`} />
        <Stat label="Routers online" value={`${t.routersOnline} of ${t.routers}`} note={t.lastRouterSeenAt ? `last seen ${when(t.lastRouterSeenAt)}` : "never connected"} />
        <Stat label="Users online now" value={String(t.usersOnline)} note={`${t.sessionsLive} live ${t.sessionsLive === 1 ? "session" : "sessions"}`} />
        <Stat label="Customers" value={String(t.customers)} note={`${t.payments} paid ${t.payments === 1 ? "purchase" : "purchases"}`} />
      </div>

      <div className="grid g21 stack" style={{ alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <Card title={`Routers (${d.routers.length})`}>
            <div className="scroll"><div style={{ minWidth: 560 }}>
              <div className="tb h" style={{ gridTemplateColumns: "1.6fr 1.2fr .9fr .6fr 1.3fr" }}><div>Router</div><div>Site</div><div>Status</div><div>Users</div><div>Last seen</div></div>
              {d.routers.map((r) => (
                <div className="tb" key={r.id} style={{ gridTemplateColumns: "1.6fr 1.2fr .9fr .6fr 1.3fr" }}>
                  <div><b>{r.name}</b><small className="muted" style={{ display: "block" }}>{r.brand}{r.ip ? ` · ${r.ip}` : ""}</small></div>
                  <div>{r.site || "None"}</div><div><span className="pill">{r.status === "online" ? "Online" : "Offline"}</span></div><div>{r.users}</div><div>{when(r.lastSeen)}</div>
                </div>
              ))}
            </div></div>
            {d.routers.length === 0 && <Empty>No routers added yet.</Empty>}
          </Card>

          <Card title="Vouchers and plans">
            <div className="biz-chips">
              {(["unused", "active", "used", "expired", "disabled"] as const).map((s) => (
                <div key={s}><b>{t.vouchers[s] || 0}</b><span className="muted">{cap(s)}</span></div>
              ))}
            </div>
            <p className="muted" style={{ fontSize: 13, margin: "10px 0 12px" }}>{vTotal} vouchers in {t.batches} {t.batches === 1 ? "batch" : "batches"} · {t.agents} {t.agents === 1 ? "agent" : "agents"}</p>
            {d.plans.map((p) => (
              <div className="pline" key={p.id}><span>{p.name} <small className="muted">· {dur(p.duration, p.unit as "hours" | "days")}, {p.speed} Mbps{p.dataGb ? `, ${p.dataGb} GB` : ""}{p.active ? "" : " · off"}</small></span><span>{money(p.price)}</span></div>
            ))}
            {d.plans.length === 0 && <Empty>No plans created yet.</Empty>}
          </Card>

          <Card title="Recent payments">
            <div className="scroll"><div style={{ minWidth: 520 }}>
              <div className="tb h" style={{ gridTemplateColumns: "1.5fr 1fr .9fr .9fr 1.3fr" }}><div>Reference</div><div>Amount</div><div>Method</div><div>Status</div><div>Date</div></div>
              {d.payments.map((p) => (
                <div className="tb" key={p.id} style={{ gridTemplateColumns: "1.5fr 1fr .9fr .9fr 1.3fr" }}>
                  <div style={{ overflowWrap: "anywhere" }}>{p.reference}</div><div>{money(p.amount)}</div><div>{cap(p.method || "") || "—"}</div><div><span className="pill">{cap(p.status)}</span></div><div>{when(p.at)}</div>
                </div>
              ))}
            </div></div>
            {d.payments.length === 0 && <Empty>No customer payments yet.</Empty>}
          </Card>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <Card title="Contact">
            <Line k="Owner" v={b.owner?.name} />
            <Line k="Owner email" v={b.owner?.email} />
            <Line k="Business email" v={b.email} />
            <Line k="Phone" v={b.phone || b.owner?.phone} />
            <Line k="Address" v={b.address} />
            <Line k="Country" v={b.country} />
          </Card>

          <Card title="PulseNet subscription">
            {d.subscription ? (
              <>
                <Line k="Plan" v={d.subscription.plan || "No plan chosen"} />
                <Line k="Status" v={SUB[d.subscription.status] || d.subscription.status} />
                <Line k="Renews" v={d.subscription.renewsAt ? day(d.subscription.renewsAt) : "—"} />
              </>
            ) : <Empty>No subscription yet.</Empty>}
            {d.invoices.length > 0 && (
              <div style={{ marginTop: 10 }}>
                {d.invoices.map((i) => <div className="pline" key={i.id}><span>{i.number} <small className="muted">· {i.issuedAt ? day(i.issuedAt) : ""}</small></span><span>{money(i.amount)} · {cap(i.status)}</span></div>)}
              </div>
            )}
          </Card>

          <Card title={`Team (${d.team.length})`}>
            {d.team.map((m) => (
              <div className="pline" key={m.id}>
                <span style={{ minWidth: 0 }}><b>{m.name || m.email}</b><small className="muted" style={{ display: "block", overflowWrap: "anywhere" }}>{m.name ? m.email : ""}</small></span>
                <span>{ROLE[m.role] || m.role}{m.invited ? " · invited" : m.status !== "active" ? ` · ${m.status}` : ""}</span>
              </div>
            ))}
            {d.team.length === 0 && <Empty>No team members.</Empty>}
          </Card>

          <Card title="Recent activity">
            {d.activity.map((a) => (
              <div className="pline" key={a.id}><span>{label(a.action)}{a.by ? <small className="muted"> · {a.by}</small> : null}</span><span className="muted" style={{ fontSize: 13 }}>{when(a.at)}</span></div>
            ))}
            {d.activity.length === 0 && <Empty>No activity recorded yet.</Empty>}
          </Card>
        </div>
      </div>
    </>
  );
}
