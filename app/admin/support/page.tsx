"use client";
import Link from "next/link";
import { useState } from "react";
import { Card } from "@/components/Cards";
import { Empty, PageHead } from "@/components/ui";
import type { SearchResults, VoucherLookup } from "@/lib/adminData";
import { dur, money, when } from "@/lib/format";
import { inviteLink } from "@/lib/inviteLink";

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).replace(/_/g, " ") : "");
const ROLE: Record<string, string> = { owner: "Owner", staff: "Staff", agent: "Agent", super_admin: "PulseNet admin", support: "PulseNet support" };
const HEALTH: Record<string, string> = { online: "Online", offline: "Offline", never: "Never connected" };
const gb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);

function BizLink({ id, name }: { id?: string | null; name?: string | null }) {
  if (!id) return <span className="muted">PulseNet</span>;
  return <Link href={`/admin/operators/${id}`} style={{ color: "inherit", overflowWrap: "anywhere" }}>{name || "Business"}</Link>;
}

function Line({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="pline"><span className="muted">{k}</span><span style={{ textAlign: "right", overflowWrap: "anywhere" }}>{v}</span></div>;
}

export default function SupportPage() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<SearchResults | null>(null);
  const [searched, setSearched] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [voucher, setVoucher] = useState<{ v: VoucherLookup; advice: string } | null>(null);
  const [vErr, setVErr] = useState("");
  const [note, setNote] = useState("");

  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = q.trim();
    if (text.length < 2) { setError("Type at least 2 characters."); return; }
    setBusy(true); setError(""); setNote(""); setVoucher(null); setVErr("");
    try {
      const r = await fetch(`/api/admin/search?q=${encodeURIComponent(text)}`, { cache: "no-store" });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error || "Search failed.");
      setRes(body); setSearched(text);
      // A full voucher code: open its details straight away.
      const exact = (body as SearchResults).vouchers.find((v) => v.code === text.toUpperCase());
      if (exact) lookup(exact.code);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  const lookup = async (code: string) => {
    setVErr("");
    try {
      const r = await fetch(`/api/admin/vouchers/${encodeURIComponent(code)}`, { cache: "no-store" });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error || "Could not look up the voucher.");
      setVoucher({ v: body.voucher, advice: body.advice });
      setTimeout(() => document.getElementById("voucher-details")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (err) { setVErr((err as Error).message); }
  };

  const reset = async (email: string, businessId?: string | null) => {
    if (!confirm(`Send a password reset email to ${email}?`)) return;
    setNote("");
    const r = await fetch("/api/admin/support", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "password_reset", email, businessId }) });
    const body = await r.json().catch(() => ({}));
    setNote(r.ok ? `Password reset email sent to ${email}.` : body.error || "Could not send the reset email.");
  };

  const copyInvite = async (email: string) => {
    const link = inviteLink(email);
    try { await navigator.clipboard.writeText(link); setNote(`Invite link for ${email} copied. Send it to them by WhatsApp or email.`); }
    catch { setNote(`Invite link for ${email}: ${link}`); }
  };

  const total = res ? Object.values(res).reduce((t, list) => t + list.length, 0) : 0;
  const v = voucher?.v;

  return (
    <>
      <PageHead title="Support" sub="Find a business, person, voucher, payment or router" />
      <Card title="Search">
        <form className="row support-search" onSubmit={search}>
          <input className="fi" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Email, phone, business, voucher code or payment reference" autoFocus />
          <button className="btn inline" type="submit" disabled={busy}>{busy ? "Searching…" : "Search"}</button>
        </form>
        {error && <p className="err" role="alert" style={{ marginBottom: 0 }}>{error}</p>}
        {note && <p className="support-note" role="status">{note}</p>}
      </Card>

      {res && total === 0 && <Card title="No results"><Empty>Nothing matches “{searched}”. Try an email, the last digits of a phone number, or a full voucher code.</Empty></Card>}

      {res && res.vouchers.length > 0 && (
        <Card title={`Vouchers (${res.vouchers.length})`}>
          {res.vouchers.map((x) => (
            <div className="pline" key={x.code}><span><b>{x.code}</b> <small className="muted">· <BizLink id={x.businessId} name={x.business} /></small></span><span><span className="pill" style={{ marginRight: 8 }}>{cap(x.status)}</span><button className="linkbtn" onClick={() => lookup(x.code)}>Details</button></span></div>
          ))}
        </Card>
      )}
      {vErr && <p className="err" role="alert">{vErr}</p>}
      {v && (
        <div id="voucher-details">
          <Card title={`Voucher ${v.code}`}>
            <p className="support-advice">{voucher!.advice}</p>
            <div className="grid support-two" style={{ alignItems: "start" }}>
              <div>
                <Line k="Status" v={cap(v.status)} />
                <Line k="Business" v={v.business ? <BizLink id={v.business.id} name={v.business.name} /> : "—"} />
                <Line k="Business phone" v={v.business?.phone || "—"} />
                <Line k="Plan" v={v.plan ? `${v.plan.name} · ${money(v.plan.price)}` : "—"} />
                <Line k="Plan gives" v={v.plan ? `${dur(v.plan.duration, v.plan.unit as "hours" | "days")}, ${v.plan.speed} Mbps${v.plan.dataGb ? `, ${v.plan.dataGb} GB` : ""}, ${v.plan.devices} ${v.plan.devices === 1 ? "device" : "devices"}${v.plan.active ? "" : " (plan switched off)"}` : "—"} />
              </div>
              <div>
                <Line k="Batch" v={v.batch ? `${v.batch.name || "Unnamed"} · ${when(v.batch.at)}` : "—"} />
                <Line k="Sold by agent" v={v.agent ? `${v.agent.name}${v.agent.phone ? ` · ${v.agent.phone}` : ""}` : "None"} />
                <Line k="First used" v={when(v.redeemedAt)} />
                <Line k="Expires" v={v.expiresAt ? when(v.expiresAt) : "—"} />
              </div>
            </div>
            <h3 className="support-sub">Where it was used</h3>
            {v.sessions.length === 0 ? <Empty>This voucher has never been used to log in.</Empty> : v.sessions.map((s, i) => (
              <div className="pline" key={i}><span>{s.router || "Unknown router"} <small className="muted">· {s.mac}{s.ip ? ` · ${s.ip}` : ""}</small></span><span>{when(s.start)}{s.stop ? "" : " · still online"} · {gb(s.down)} down</span></div>
            ))}
            <h3 className="support-sub">Payments</h3>
            {v.payments.length === 0 ? <Empty>No online payment is linked to this voucher.</Empty> : v.payments.map((p) => (
              <div className="pline" key={p.reference}><span>{p.reference}</span><span>{money(p.amount)} · {cap(p.status)} · {when(p.at)}</span></div>
            ))}
          </Card>
        </div>
      )}

      {res && res.businesses.length > 0 && (
        <Card title={`Businesses (${res.businesses.length})`}>
          {res.businesses.map((b) => (
            <div className="pline" key={b.id}><span style={{ minWidth: 0 }}><BizLink id={b.id} name={b.name} /><small className="muted" style={{ display: "block", overflowWrap: "anywhere" }}>{[b.email, b.phone].filter(Boolean).join(" · ")}</small></span><span className="pill">{cap(b.status)}</span></div>
          ))}
        </Card>
      )}
      {res && res.people.length > 0 && (
        <Card title={`People (${res.people.length})`}>
          {res.people.map((p) => (
            <div className="pline" key={p.id}>
              <span style={{ minWidth: 0 }}><b>{p.name || p.email}</b><small className="muted" style={{ display: "block", overflowWrap: "anywhere" }}>{ROLE[p.role] || p.role}{p.business ? <> at <BizLink id={p.businessId} name={p.business} /></> : null}{p.email ? ` · ${p.email}` : ""}{p.phone ? ` · ${p.phone}` : ""}</small></span>
              {p.email && <button className="linkbtn" onClick={() => reset(p.email, p.businessId)}>Send password reset</button>}
            </div>
          ))}
        </Card>
      )}
      {res && res.invites.length > 0 && (
        <Card title={`Invited, not joined yet (${res.invites.length})`}>
          {res.invites.map((i) => (
            <div className="pline" key={i.id}>
              <span style={{ minWidth: 0 }}><b style={{ overflowWrap: "anywhere" }}>{i.email}</b><small className="muted" style={{ display: "block" }}>{ROLE[i.role] || i.role}{i.business ? <> at <BizLink id={i.businessId} name={i.business} /></> : null} · invited {when(i.at)}</small></span>
              <button className="linkbtn" onClick={() => copyInvite(i.email)}>Copy invite link</button>
            </div>
          ))}
        </Card>
      )}
      {res && res.payments.length > 0 && (
        <Card title={`Payments (${res.payments.length})`}>
          {res.payments.map((p) => (
            <div className="pline" key={p.id}><span style={{ minWidth: 0 }}><b style={{ overflowWrap: "anywhere" }}>{p.reference}</b><small className="muted" style={{ display: "block" }}><BizLink id={p.businessId} name={p.business} /> · {when(p.at)}</small></span><span>{money(p.amount)} · {cap(p.status)}</span></div>
          ))}
        </Card>
      )}
      {res && res.routers.length > 0 && (
        <Card title={`Routers (${res.routers.length})`}>
          {res.routers.map((r) => (
            <div className="pline" key={r.id}><span style={{ minWidth: 0 }}><b>{r.name}</b><small className="muted" style={{ display: "block" }}><BizLink id={r.businessId} name={r.business} />{r.site ? ` · ${r.site}` : ""}</small></span><span><span className={`pill health-${r.health}`}>{HEALTH[r.health]}</span><small className="muted" style={{ display: "block", textAlign: "right" }}>{r.lastSeen ? `seen ${when(r.lastSeen)}` : ""}</small></span></div>
          ))}
        </Card>
      )}
    </>
  );
}
