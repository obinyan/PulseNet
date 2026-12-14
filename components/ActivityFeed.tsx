"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ACTIVITY_GROUPS, describeActivity, type ActivityEntry } from "@/lib/activityLabels";
import { when } from "@/lib/format";
import { Empty } from "./ui";

/**
 * A filterable, paged activity log. `source` is the API route (admin or owner);
 * `sample` replaces the API in the demo, where there is no database.
 */
export function ActivityFeed({ source, business = "", showBusiness = false, groups = ACTIVITY_GROUPS, sample }: {
  source: string; business?: string; showBusiness?: boolean; groups?: typeof ACTIVITY_GROUPS; sample?: ActivityEntry[];
}) {
  const [group, setGroup] = useState("");
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (before?: number) => {
    if (sample) {
      const g = groups.find((x) => x.id === group);
      setEntries(sample.filter((e) => !g || g.actions.includes(e.action))); setMore(false); return;
    }
    setBusy(true);
    try {
      const qs = new URLSearchParams();
      if (business) qs.set("business", business);
      if (group) qs.set("group", group);
      if (before) qs.set("before", String(before));
      const res = await fetch(`${source}?${qs}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not load the activity log.");
      setEntries((old) => (before && old ? [...old, ...body.entries] : body.entries));
      setMore(Boolean(body.more)); setError("");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }, [source, business, group, groups, sample]);
  useEffect(() => { load(); }, [load]);

  const cols = showBusiness ? "2.6fr 1.3fr 1.2fr 1.1fr" : "2.8fr 1.3fr 1.1fr";
  return (
    <>
      <div className="chips" role="group" aria-label="Show" style={{ marginBottom: 12 }}>
        <button className={`chip ${group === "" ? "on" : ""}`} aria-pressed={group === ""} onClick={() => setGroup("")}>All</button>
        {groups.map((g) => <button key={g.id} className={`chip ${group === g.id ? "on" : ""}`} aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>{g.label}</button>)}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {entries === null ? <p className="muted">Loading activity…</p> : (
        <>
          <div className="scroll"><div style={{ minWidth: showBusiness ? 640 : 500 }}>
            <div className="tb h" style={{ gridTemplateColumns: cols }}><div>What happened</div>{showBusiness && <div>Business</div>}<div>Who</div><div>When</div></div>
            {entries.map((e) => (
              <div className="tb" key={e.id} style={{ gridTemplateColumns: cols }}>
                <div style={{ overflowWrap: "anywhere" }}>{describeActivity(e)}</div>
                {showBusiness && <div style={{ minWidth: 0 }}>{e.businessId ? <Link href={`/admin/operators/${e.businessId}`} style={{ color: "inherit", overflowWrap: "anywhere" }}>{e.business || "Business"}</Link> : "PulseNet"}</div>}
                <div style={{ overflowWrap: "anywhere" }}>{e.by || "—"}</div>
                <div>{when(e.at)}</div>
              </div>
            ))}
          </div></div>
          {entries.length === 0 && <Empty>{group ? "Nothing of this kind has happened yet." : "No activity recorded yet."}</Empty>}
          {more && <button className="btn ghost" style={{ marginTop: 12 }} disabled={busy} onClick={() => load(entries.at(-1)?.id as number)}>{busy ? "Loading…" : "Show older activity"}</button>}
        </>
      )}
    </>
  );
}
