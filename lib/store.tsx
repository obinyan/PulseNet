"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { DEMO_MODE, SAMPLE_CUSTOMERS, SAMPLE_PAYMENTS, SAMPLE_SESSIONS, demoStoreSeed } from "./demo";
import { DEMO_STORE_KEY, LIVE_DEMO_HOURS, isLiveDemoBrowser } from "./liveDemo";

import type { BillingState } from "./billing";
export * from "./storeTypes";
import type { Router, Plan, VStatus, Voucher, Batch, Session, Customer, Payment, Agent, Member, Profile, Settings, PlanInput } from "./storeTypes";
import { DEFAULT_SETTINGS } from "./storeTypes";

export const RADIUS_HOST = process.env.NEXT_PUBLIC_RADIUS_HOST || "YOUR_SERVER_IP";
const KEY = "pulsenet.v1";
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
function rand(len: number, set: string) {
  const a = new Uint32Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => set[n % set.length]).join("");
}
export const CHARSETS = { safe: ALPHA, numbers: "0123456789", letters: "ABCDEFGHJKLMNPQRSTUVWXYZ" };
export function makeCode(f: Settings["voucherFormat"], prefix: string) {
  const sep = f.separator === "dash" ? "-" : "";
  const raw = rand(f.length, CHARSETS[f.charset]);
  const body = f.group > 0 && f.group < f.length ? (raw.match(new RegExp(`.{1,${f.group}}`, "g")) || [raw]).join(sep) : raw;
  const code = `${prefix ? prefix.toUpperCase() + sep : ""}${body}`;
  return f.caseMode === "lower" ? code.toLowerCase() : code;
}
export const effStatus = (v: Voucher): VStatus => (v.status === "unused" && v.expiresAt && v.expiresAt < Date.now() ? "expired" : v.status);
export function routerScript(r: Router, d: Settings["routerDefaults"], portalHost = "") {
  const lines = [
    `# PulseNet setup for ${r.name}`,
    `/radius add service=hotspot address=${RADIUS_HOST} secret=${r.secret}`,
    // http-pap lets the PulseNet login page send the voucher code to the router.
    `/ip hotspot profile set [find] use-radius=yes radius-interim-update=${d.accountingMinutes}m login-by=${d.rememberDevices ? "mac,http-chap,http-pap" : "http-chap,http-pap"}`,
    `/ip hotspot user profile set [find] idle-timeout=${d.idleMinutes}m shared-users=${d.devices}`,
    `/ip dns set servers=${[d.dns1, d.dns2].filter(Boolean).join(",")}`,
    // Customers must reach the PulseNet login page before they have signed in.
    ...(portalHost ? [`/ip hotspot walled-garden add dst-host=${portalHost} comment=PulseNet`] : []),
    ...d.freeSites.map((x) => `/ip hotspot walled-garden add dst-host=${x}`),
  ];
  return lines.join("\n");
}

/** login.html for the router's hotspot folder: sends customers to the PulseNet login page. */
export function routerLoginPage(r: Router, origin: string) {
  const url = `${origin}/portal/${r.id}?login=$(link-login-only)&dst=$(link-orig-esc)&mac=$(mac-esc)&error=$(error)`;
  return [
    "<!DOCTYPE html>",
    `<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`,
    `<title>Wi-Fi login</title><meta http-equiv="refresh" content="0; url=${url}"></head>`,
    `<body style="font-family:sans-serif;text-align:center;padding:40px 16px">`,
    `<p>Opening the login page…</p><p><a href="${url}">Tap here if nothing happens</a></p></body></html>`,
  ].join("\n");
}

type Data = { routers: Router[]; plans: Plan[]; vouchers: Voucher[]; batches: Batch[]; agents: Agent[]; team: Member[]; profile: Profile; settings: Settings };
const EMPTY: Data = { routers: [], plans: [], vouchers: [], batches: [], agents: [], team: [], profile: { name: "", email: "", phone: "", country: "Nigeria", currency: "NGN", timezone: "Africa/Lagos", address: "" }, settings: DEFAULT_SETTINGS };
type Ctx = Data & {
  ready: boolean;
  /** "server": a real account, saved in the database. "local": demo or local testing, saved in this browser. */
  mode: "server" | "local";
  role: "owner" | "staff" | "agent";
  /** PulseNet subscription summary (real accounts only). */
  billing: BillingState | null;
  syncError: string;
  clearSyncError: () => void;
  refresh: () => Promise<void>;
  sessions: Session[];
  customers: Customer[];
  payments: Payment[];
  addAgent: (a: Omit<Agent, "id" | "createdAt" | "active">) => void;
  removeAgent: (id: string) => void;
  toggleAgent: (id: string) => void;
  inviteMember: (m: { name: string; email: string; role: Member["role"] }) => void;
  removeMember: (id: string) => void;
  saveProfile: (p: Profile) => void;
  updateSettings: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  resetAll: () => void;
  addRouter: (i: { name: string; site: string; brand: string }) => Promise<Router>;
  removeRouter: (id: string) => void;
  addPlan: (p: PlanInput) => void;
  updatePlan: (id: string, p: PlanInput) => void;
  removePlan: (id: string) => void;
  duplicatePlan: (id: string) => void;
  togglePlan: (id: string) => void;
  generate: (i: { planId: string; qty: number; prefix: string; name: string }) => Promise<Batch>;
  setVoucherStatus: (code: string, s: VStatus) => void;
};
const C = createContext<Ctx | null>(null);
export const useStore = () => {
  const c = useContext(C);
  if (!c) throw new Error("useStore outside StoreProvider");
  return c;
};
// Same as useStore, but returns null outside the operator dashboard (e.g. the admin area).
export const useOptionalStore = () => useContext(C);

type ServerLists = { sessions: Session[]; customers: Customer[]; payments: Payment[] };
const NO_LISTS: ServerLists = { sessions: [], customers: [], payments: [] };

async function callApi(action: string, details: Record<string, unknown>) {
  const res = await fetch("/api/data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...details }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "The change could not be saved. Please try again.");
  return body;
}

// The dashboard's data.
//   Real accounts ("server" mode): read from and saved to the database through /api/data.
//   Live demo and local testing ("local" mode): saved in this browser only.
export function StoreProvider({ children, accountData = true }: { children: React.ReactNode; accountData?: boolean }) {
  const [data, setData] = useState<Data>(EMPTY);
  const [ready, setReady] = useState(false);
  const [sample, setSample] = useState(false);
  const [mode, setMode] = useState<"server" | "local">("local");
  const [role, setRole] = useState<Ctx["role"]>("owner");
  const [billing, setBilling] = useState<BillingState | null>(null);
  const [lists, setLists] = useState<ServerLists>(NO_LISTS);
  const [syncError, setSyncError] = useState("");
  const storeKey = useRef(KEY);
  const modeRef = useRef<"server" | "local">("local");

  const refresh = async () => {
    if (modeRef.current !== "server") return;
    try {
      const res = await fetch("/api/data", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not load your data.");
      setData({ ...EMPTY, ...body.data });
      setLists({ sessions: body.sessions || [], customers: body.customers || [], payments: body.payments || [] });
      setRole(body.role || "owner");
      setBilling(body.billing || null);
    } catch (error) {
      setSyncError((error as Error).message || "Could not load your data.");
    }
  };
  // Send a change to the database; if it fails, show why and reload what is really saved.
  const save = (action: string, details: Record<string, unknown>) => {
    if (modeRef.current !== "server") return;
    callApi(action, details).catch((error) => { setSyncError((error as Error).message); refresh(); });
  };

  useEffect(() => {
    if (!isLiveDemoBrowser() && !DEMO_MODE) {
      modeRef.current = "server";
      setMode("server");
      // The customer login page is public: it never loads the business account.
      if (!accountData) { setReady(true); return undefined; }
      refresh().finally(() => setReady(true));
      const timer = window.setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 60000);
      return () => window.clearInterval(timer);
    }
    // Public live demo: keep the sample business under its own key so a real account's
    // data saved in this browser is never touched. Fresh sample data after 24 hours.
    if (isLiveDemoBrowser()) {
      storeKey.current = DEMO_STORE_KEY;
      setSample(true);
      let startedAt = 0;
      try { startedAt = Number(JSON.parse(localStorage.getItem(DEMO_STORE_KEY) || "{}").demoStartedAt) || 0; } catch {}
      if (!startedAt || Date.now() - startedAt > LIVE_DEMO_HOURS * 3600000) localStorage.setItem(DEMO_STORE_KEY, JSON.stringify({ ...EMPTY, ...demoStoreSeed(), demoStartedAt: Date.now() }));
    } else if (DEMO_MODE) setSample(true);
    const KEY_NOW = storeKey.current;
    if (DEMO_MODE && KEY_NOW === KEY) {
      (window as unknown as { pulsenetDemo?: object }).pulsenetDemo = { reset() { localStorage.removeItem(KEY); window.location.reload(); }, empty() { localStorage.setItem(KEY, JSON.stringify(EMPTY)); window.location.reload(); } };
      if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify({ ...EMPTY, ...demoStoreSeed() }));
    }
    try { const raw = localStorage.getItem(KEY_NOW); if (raw) { const j = JSON.parse(raw); setData({ ...EMPTY, ...j, profile: { ...EMPTY.profile, ...(j.profile || {}) }, settings: Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map((k) => { const key = k as keyof Settings; const dv = DEFAULT_SETTINGS[key]; const sv = (j.settings || {})[key]; return [k, Array.isArray(dv) ? sv ?? dv : { ...dv, ...(sv || {}) }]; })) as Settings }); } } catch {}
    setReady(true);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!ready || modeRef.current !== "local") return;
    try {
      const extra = storeKey.current === DEMO_STORE_KEY ? { demoStartedAt: Number(JSON.parse(localStorage.getItem(DEMO_STORE_KEY) || "{}").demoStartedAt) || Date.now() } : {};
      localStorage.setItem(storeKey.current, JSON.stringify({ ...data, ...extra }));
    } catch {}
  }, [data, ready]);

  const addRouter: Ctx["addRouter"] = async (i) => {
    if (modeRef.current === "server") {
      const { router } = await callApi("addRouter", i);
      setData((d) => ({ ...d, routers: [router, ...d.routers] }));
      return router as Router;
    }
    const r: Router = { id: uid(), name: i.name, site: i.site, brand: i.brand, secret: rand(20, ALPHA.toLowerCase() + "23456789"), status: "offline", users: 0, lastSeen: null, createdAt: Date.now() };
    setData((d) => ({ ...d, routers: [r, ...d.routers] }));
    return r;
  };
  const generate: Ctx["generate"] = async ({ planId, qty, prefix, name }) => {
    if (modeRef.current === "server") {
      const { batch, vouchers } = await callApi("generate", { planId, qty, prefix, name });
      setData((d) => ({ ...d, batches: [batch, ...d.batches], vouchers: [...vouchers, ...d.vouchers] }));
      return batch as Batch;
    }
    const f = data.settings.voucherFormat;
    const pre = (prefix || f.prefix).replace(/[^a-z0-9]/gi, "").slice(0, 4);
    const taken = new Set(data.vouchers.map((v) => v.code));
    const now = Date.now();
    const batch: Batch = { id: uid(), name: name.trim() || `Batch ${data.batches.length + 1}`, planId, qty, createdAt: now };
    const list: Voucher[] = [];
    let tries = 0;
    while (list.length < qty && tries++ < qty * 50 + 200) {
      const code = makeCode(f, pre);
      if (taken.has(code)) continue;
      taken.add(code);
      list.push({ code, planId, batchId: batch.id, status: "unused", createdAt: now, expiresAt: f.expiryDays ? now + f.expiryDays * 86400000 : null });
    }
    batch.qty = list.length;
    setData((d) => ({ ...d, batches: [batch, ...d.batches], vouchers: [...list, ...d.vouchers] }));
    return batch;
  };
  const value: Ctx = {
    ...data, ready, mode, role, billing, syncError, clearSyncError: () => setSyncError(""), refresh,
    sessions: mode === "server" ? lists.sessions : (ready && sample ? SAMPLE_SESSIONS : []) as Session[],
    customers: mode === "server" ? lists.customers : (ready && sample ? SAMPLE_CUSTOMERS : []) as Customer[],
    payments: mode === "server" ? lists.payments : (ready && sample ? SAMPLE_PAYMENTS : []) as Payment[],
    addAgent: (a) => {
      if (mode === "server") { callApi("addAgent", { agent: a }).then(({ agent }) => setData((d) => ({ ...d, agents: [agent, ...d.agents] }))).catch((e) => setSyncError(e.message)); return; }
      setData((d) => ({ ...d, agents: [{ ...a, id: uid(), active: true, createdAt: Date.now() }, ...d.agents] }));
    },
    removeAgent: (id) => { setData((d) => ({ ...d, agents: d.agents.filter((x) => x.id !== id) })); save("removeAgent", { id }); },
    toggleAgent: (id) => {
      const next = !data.agents.find((x) => x.id === id)?.active;
      setData((d) => ({ ...d, agents: d.agents.map((x) => (x.id === id ? { ...x, active: next } : x)) }));
      save("toggleAgent", { id, active: next });
    },
    inviteMember: (m) => {
      if (mode === "server") { callApi("inviteMember", m).then(({ member }) => setData((d) => ({ ...d, team: [member, ...d.team] }))).catch((e) => setSyncError(e.message)); return; }
      setData((d) => ({ ...d, team: [{ ...m, id: uid(), status: "invited", createdAt: Date.now() }, ...d.team] }));
    },
    removeMember: (id) => { setData((d) => ({ ...d, team: d.team.filter((x) => x.id !== id) })); save("removeMember", { id }); },
    saveProfile: (p) => { setData((d) => ({ ...d, profile: p })); save("saveProfile", { profile: p }); },
    updateSettings: (k, v) => { setData((d) => ({ ...d, settings: { ...d.settings, [k]: v } })); save("updateSettings", { key: k, value: v }); },
    resetAll: () => { if (mode === "local") setData(EMPTY); },
    addRouter, generate,
    removeRouter: (id) => { setData((d) => ({ ...d, routers: d.routers.filter((r) => r.id !== id) })); save("removeRouter", { id }); },
    addPlan: (p) => {
      if (mode === "server") { callApi("addPlan", { plan: p }).then(({ plan }) => setData((d) => ({ ...d, plans: [plan, ...d.plans] }))).catch((e) => setSyncError(e.message)); return; }
      setData((d) => ({ ...d, plans: [{ ...p, id: uid(), active: true, createdAt: Date.now() }, ...d.plans] }));
    },
    updatePlan: (id, p) => { setData((d) => ({ ...d, plans: d.plans.map((x) => (x.id === id ? { ...x, ...p } : x)) })); save("updatePlan", { id, plan: p }); },
    removePlan: (id) => { setData((d) => ({ ...d, plans: d.plans.filter((x) => x.id !== id) })); save("removePlan", { id }); },
    duplicatePlan: (id) => {
      if (mode === "server") { callApi("duplicatePlan", { id }).then(({ plan }) => setData((d) => ({ ...d, plans: [plan, ...d.plans] }))).catch((e) => setSyncError(e.message)); return; }
      setData((d) => { const p = d.plans.find((x) => x.id === id); return p ? { ...d, plans: [{ ...p, id: uid(), name: `${p.name} copy`, createdAt: Date.now() }, ...d.plans] } : d; });
    },
    togglePlan: (id) => {
      const next = !data.plans.find((x) => x.id === id)?.active;
      setData((d) => ({ ...d, plans: d.plans.map((x) => (x.id === id ? { ...x, active: next } : x)) }));
      save("togglePlan", { id, active: next });
    },
    setVoucherStatus: (code, s) => { setData((d) => ({ ...d, vouchers: d.vouchers.map((v) => (v.code === code ? { ...v, status: s } : v)) })); save("setVoucherStatus", { code, status: s }); },
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}
