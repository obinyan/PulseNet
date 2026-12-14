"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Stat } from "@/components/Cards";
import { Empty, PageHead } from "@/components/ui";
import type { RouterHealthRow } from "@/lib/adminData";
import { when } from "@/lib/format";

type Filter = "problems" | "offline" | "never" | "online" | "all";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "problems", label: "Needs attention" }, { id: "offline", label: "Offline" },
  { id: "never", label: "Never connected" }, { id: "online", label: "Online" }, { id: "all", label: "All" },
];
const HEALTH = { online: "Online", offline: "Offline", never: "Never connected" } as const;

function since(t: number | null, now: number) {
  if (!t) return "";
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m ago`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}

export default function RouterHealthPage() {
  const [rows, setRows] = useState<RouterHealthRow[] | null>(null);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("problems");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/routers", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not load routers.");
      setRows(body.routers); setNow(body.at); setError("");
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => {
    load();
    const t = window.setInterval(() => { if (document.visibilityState === "visible") load(); }, 60000);
    return () => window.clearInterval(t);
  }, [load]);

  const all = rows || [];
  const count = (h: RouterHealthRow["health"]) => all.filter((r) => r.health === h).length;
  const users = all.reduce((t, r) => t + r.users, 0);
  const offlineBiz = new Set(all.filter((r) => r.health === "offline").map((r) => r.business.id)).size;

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const order = { offline: 0, never: 1, online: 2 } as const;
    return all
      .filter((r) => filter === "all" || (filter === "problems" ? r.health !== "online" : r.health === filter))
      .filter((r) => !s || [r.name, r.site, r.business.name, r.ip].some((v) => v.toLowerCase().includes(s)))
      // Problems first; the most recent outage first, since it is the one people are calling about.
      .sort((a, b) => order[a.health] - order[b.health] || (b.lastSeen || b.createdAt || 0) - (a.lastSeen || a.createdAt || 0));
  }, [all, filter, q]);

  const cols = "1.5fr 1.6fr 1fr 1.1fr .6fr 1.4fr";
  return (
    <>
      <PageHead title="Router health" sub="Every router on PulseNet, problems first" />
      {error && <p className="err" role="alert">{error}</p>}
      {!rows ? <p className="muted">Loading routers…</p> : (
        <>
          <div className="autofit">
            <Stat label="Routers online" value={`${count("online")} of ${all.length}`} note={`${users} ${users === 1 ? "user" : "users"} online now`} />
            <Stat label="Offline" value={String(count("offline"))} note={`at ${offlineBiz} ${offlineBiz === 1 ? "business" : "businesses"}`} />
            <Stat label="Never connected" value={String(count("never"))} note="added but not set up yet" />
          </div>
          <Card title="Routers">
            <div className="row" style={{ flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              <div className="chips" role="group" aria-label="Show">
                {FILTERS.map((f) => <button key={f.id} className={`chip ${filter === f.id ? "on" : ""}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}
              </div>
              <input className="fi" style={{ maxWidth: 280 }} aria-label="Search routers" placeholder="Search router, site or business" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="scroll"><div style={{ minWidth: 720 }}>
              <div className="tb h" style={{ gridTemplateColumns: cols }}><div>Router</div><div>Business</div><div>Status</div><div>Offline for</div><div>Users</div><div>Last seen</div></div>
              {shown.map((r) => (
                <div className="tb" key={r.id} style={{ gridTemplateColumns: cols }}>
                  <div style={{ minWidth: 0 }}><b>{r.name}</b><small className="muted" style={{ display: "block" }}>{[r.site, r.brand, r.ip].filter(Boolean).join(" · ")}</small></div>
                  <div style={{ minWidth: 0 }}><Link href={`/admin/operators/${r.business.id}`} style={{ color: "inherit", overflowWrap: "anywhere" }}>{r.business.name}</Link>{r.business.suspended && <small className="muted" style={{ display: "block" }}>Business suspended</small>}</div>
                  <div><span className={`pill health-${r.health}`}>{HEALTH[r.health]}</span></div>
                  <div>{r.health === "offline" ? since(r.lastSeen, now).replace(" ago", "") : r.health === "never" ? `added ${since(r.createdAt, now)}` : "—"}</div>
                  <div>{r.users}</div>
                  <div>{when(r.lastSeen)}</div>
                </div>
              ))}
            </div></div>
            {shown.length === 0 && <Empty>{all.length === 0 ? "No routers have been added on PulseNet yet." : filter === "problems" && !q ? "Every router is online." : "No routers match."}</Empty>}
            <p className="muted" style={{ fontSize: 12, margin: "12px 0 0" }}>A router counts as online when it has reported in during the last 15 minutes. This page refreshes every minute.</p>
          </Card>
        </>
      )}
    </>
  );
}
