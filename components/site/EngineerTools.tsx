"use client";

import { useMemo, useState } from "react";

// Free calculators for hotspot engineers and Wi-Fi businesses (public /tools page).
// Everything runs in the browser: nothing is saved or sent anywhere.

const naira = (n: number) => "₦" + Math.round(n).toLocaleString("en-NG");
const roundTo = (n: number, step: number) => Math.max(step, Math.round(n / step) * step);
const num = (v: string) => { const n = Number(v.replace(/,/g, "")); return Number.isFinite(n) && n >= 0 ? n : 0; };

function Field({ label, hint, value, onChange, suffix }: { label: string; hint?: string; value: string; onChange: (v: string) => void; suffix?: string }) {
  return (
    <label className="pn-tool-field">
      <span>{label}</span>
      <div className="pn-tool-input">
        <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
        {suffix && <em>{suffix}</em>}
      </div>
      {hint && <small>{hint}</small>}
    </label>
  );
}

/* ---------------------------------------------------------------- voucher prices */
const DATA_PLANS = [1, 3, 5, 10, 20];

export function VoucherCalculator() {
  const [bill, setBill] = useState("150000");
  const [other, setOther] = useState("60000");
  const [gb, setGb] = useState("1500");
  const [margin, setMargin] = useState("40");

  const r = useMemo(() => {
    const costs = num(bill) + num(other);
    const sold = num(gb);
    const m = Math.min(num(margin), 300) / 100;
    if (!sold) return null;
    const costPerGb = costs / sold;
    const pricePerGb = costPerGb * (1 + m);
    return {
      costs, costPerGb, pricePerGb,
      plans: DATA_PLANS.map((size) => {
        const price = roundTo(pricePerGb * size * (size >= 10 ? 0.9 : 1), 50);
        return { size, price, breakEven: Math.ceil(costs / price) };
      }),
    };
  }, [bill, other, gb, margin]);

  return (
    <section className="pn-tool" id="voucher-prices">
      <div className="pn-tool-head">
        <h2>Voucher price calculator</h2>
        <p>Work out what to charge per GB so your internet bill and running costs are covered, with profit on top.</p>
      </div>
      <div className="pn-tool-grid">
        <div className="pn-tool-form">
          <Field label="Monthly internet bill" suffix="₦" value={bill} onChange={setBill} hint="What you pay your ISP each month." />
          <Field label="Other monthly costs" suffix="₦" value={other} onChange={setOther} hint="Power or fuel, rent share, staff, agent commission." />
          <Field label="Data you expect to sell each month" suffix="GB" value={gb} onChange={setGb} hint="Not your line's limit: what customers will actually use." />
          <Field label="Profit margin" suffix="%" value={margin} onChange={setMargin} />
        </div>
        <div className="pn-tool-result" aria-live="polite">
          {!r ? <p className="pn-tool-empty">Enter the data you expect to sell to see prices.</p> : <>
            <div className="pn-tool-stats">
              <div><span>Your cost per GB</span><b>{naira(r.costPerGb)}</b></div>
              <div><span>Charge per GB</span><b>{naira(r.pricePerGb)}</b></div>
            </div>
            <table className="pn-tool-table">
              <thead><tr><th>Plan</th><th>Suggested price</th><th>Sell this many to cover costs</th></tr></thead>
              <tbody>{r.plans.map((p) => (
                <tr key={p.size}><td>{p.size} GB</td><td>{naira(p.price)}</td><td>{p.breakEven.toLocaleString("en-NG")} a month</td></tr>
              ))}</tbody>
            </table>
            <p className="pn-tool-note">Prices are rounded to the nearest ₦50. Plans of 10 GB and more get 10% off per GB, so bigger plans look like better value. Check what nearby hotspots charge before you settle.</p>
          </>}
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- bandwidth */
const USES = [
  { key: "browse", label: "Browsing, WhatsApp and social media", down: 1.5, up: 0.5 },
  { key: "video", label: "Video (YouTube, TikTok, Netflix)", down: 4, up: 0.5 },
  { key: "calls", label: "Video calls and online classes", down: 2.5, up: 2 },
] as const;

export function BandwidthPlanner() {
  const [users, setUsers] = useState("60");
  const [active, setActive] = useState("40");
  const [mix, setMix] = useState<Record<string, string>>({ browse: "60", video: "30", calls: "10" });

  const r = useMemo(() => {
    const online = Math.max(1, Math.round(num(users) * Math.min(num(active), 100) / 100));
    const total = USES.reduce((s, u) => s + num(mix[u.key] || "0"), 0);
    if (!num(users) || !total) return null;
    let down = 0, up = 0;
    for (const u of USES) { const share = num(mix[u.key] || "0") / total; down += online * share * u.down; up += online * share * u.up; }
    const needDown = Math.ceil(down * 1.25), needUp = Math.ceil(up * 1.25);
    const perDown = Math.max(1, Math.min(10, Math.round((down / online) * 1.5)));
    const perUp = Math.max(1, Math.round(perDown / 3));
    return { online, needDown, needUp, perDown, perUp, total };
  }, [users, active, mix]);

  return (
    <section className="pn-tool" id="bandwidth">
      <div className="pn-tool-head">
        <h2>Bandwidth planner</h2>
        <p>Estimate the internet speed a hotspot needs at its busiest time, and a fair speed limit for each user.</p>
      </div>
      <div className="pn-tool-grid">
        <div className="pn-tool-form">
          <Field label="Customers on a busy day" value={users} onChange={setUsers} />
          <Field label="Online at the same time, at the busiest hour" suffix="%" value={active} onChange={setActive} hint="Cafés and hostels are often 30–50%. Campuses in the evening can be higher." />
          <fieldset className="pn-tool-mix">
            <legend>What people mostly do (%)</legend>
            {USES.map((u) => (
              <Field key={u.key} label={u.label} suffix="%" value={mix[u.key]} onChange={(v) => setMix((m) => ({ ...m, [u.key]: v }))} />
            ))}
          </fieldset>
        </div>
        <div className="pn-tool-result" aria-live="polite">
          {!r ? <p className="pn-tool-empty">Enter your customers and what they do to see the speed you need.</p> : <>
            <div className="pn-tool-stats">
              <div><span>Online at once</span><b>{r.online}</b></div>
              <div><span>Download speed needed</span><b>{r.needDown} Mbps</b></div>
              <div><span>Upload speed needed</span><b>{r.needUp} Mbps</b></div>
              <div><span>Limit per user</span><b>{r.perDown} Mbps</b></div>
            </div>
            <p className="pn-tool-label">MikroTik hotspot user profile, rate limit (upload/download):</p>
            <code className="pn-tool-code">{r.perUp}M/{r.perDown}M</code>
            <p className="pn-tool-note">Includes 25% spare capacity. Not everyone uses their full limit at once, so the per-user limit can be higher than an even split. {r.total !== 100 && <>Your mix adds up to {r.total}%, so it was scaled to 100%. </>}These are estimates: check real use in PulseNet after a week and adjust.</p>
          </>}
        </div>
      </div>
    </section>
  );
}
