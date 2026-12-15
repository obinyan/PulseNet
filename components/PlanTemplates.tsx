"use client";
import { useState } from "react";
import { Card } from "@/components/Cards";
import { dur } from "@/lib/format";
import { PLAN_TEMPLATES, type PlanTemplate } from "@/lib/planTemplates";
import { useStore } from "@/lib/store";

// "Start from a template": pick the kind of place, adjust names and prices, then create the plans.
export function PlanTemplates({ onClose }: { onClose?: () => void }) {
  const { plans, addPlan } = useStore();
  const [tpl, setTpl] = useState<PlanTemplate | null>(null);
  const [rows, setRows] = useState<{ on: boolean; name: string; price: string }[]>([]);
  const [done, setDone] = useState("");

  const pick = (t: PlanTemplate) => {
    setTpl(t); setDone("");
    const taken = new Set(plans.map((p) => p.name.trim().toLowerCase()));
    setRows(t.plans.map((p) => ({ on: !taken.has(p.name.toLowerCase()), name: p.name, price: String(p.price) })));
  };
  const chosen = rows.filter((r) => r.on);
  const bad = chosen.some((r) => !r.name.trim() || r.price === "" || !(Number(r.price) >= 0));

  const create = () => {
    if (!tpl || bad || chosen.length === 0) return;
    tpl.plans.forEach((p, i) => {
      const r = rows.at(i);
      if (r?.on) addPlan({ name: r.name.trim(), price: Number(r.price), duration: p.duration, unit: p.unit, speed: p.speed, dataGb: p.dataGb, devices: p.devices });
    });
    setDone(`${chosen.length} ${chosen.length === 1 ? "plan" : "plans"} created from the ${tpl.name} template. You can edit or switch off any of them.`);
    setTpl(null);
  };

  return (
    <Card title="Start from a template">
      {!tpl ? (
        <>
          <p className="muted" style={{ margin: "0 0 12px", fontSize: 14 }}>Pick the kind of place you run. You can change every name and price before anything is created.</p>
          <div className="tpl-grid">
            {PLAN_TEMPLATES.map((t) => (
              <button key={t.id} className="tpl" onClick={() => pick(t)}>
                <b>{t.name}</b><span className="muted">{t.forWho}</span>
                <small>{t.plans.map((p) => p.name).join(" · ")}</small>
              </button>
            ))}
          </div>
          {done && <p className="support-note" role="status">{done}</p>}
          {onClose && <button className="linkbtn" style={{ marginTop: 12 }} onClick={onClose}>Close</button>}
        </>
      ) : (
        <>
          <p style={{ margin: "0 0 10px" }}><b>{tpl.name}</b> <span className="muted">· untick any plan you don’t want</span></p>
          {tpl.plans.map((p, i) => {
            const r = rows.at(i)!;
            const upd = (x: Partial<typeof r>) => setRows(rows.map((y, j) => (j === i ? { ...y, ...x } : y)));
            return (
              <div className="tpl-row" key={p.name}>
                <input type="checkbox" checked={r.on} onChange={(e) => upd({ on: e.target.checked })} aria-label={`Include ${p.name}`} />
                <input className="fi" value={r.name} onChange={(e) => upd({ name: e.target.value })} aria-label="Plan name" disabled={!r.on} />
                <span className="muted tpl-spec">{dur(p.duration, p.unit)} · {p.speed} Mbps · {p.dataGb === null ? "no data cap" : `${p.dataGb} GB`}{p.devices > 1 ? ` · ${p.devices} devices` : ""}</span>
                <label className="tpl-price"><span>₦</span><input className="fi" type="number" min="0" value={r.price} onChange={(e) => upd({ price: e.target.value })} aria-label={`${p.name} price in naira`} disabled={!r.on} /></label>
              </div>
            );
          })}
          {bad && <p className="err" role="alert">Every ticked plan needs a name and a price of 0 or more.</p>}
          <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            <button className="btn inline" disabled={bad || chosen.length === 0} onClick={create}>Create {chosen.length} {chosen.length === 1 ? "plan" : "plans"}</button>
            <button className="btn inline ghost" onClick={() => setTpl(null)}>Back</button>
          </div>
        </>
      )}
    </Card>
  );
}
