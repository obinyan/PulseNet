import type { ActivityEntry } from "./activityLabels";
import { sampleBilling } from "./billing";
// ─────────────────────────────────────────────────────────────────────────────
// PulseNet DEMO MODE — a local stand-in for Supabase, for testing on your own computer.
//
// It switches on ONLY when the app runs with `pnpm dev` AND SUPABASE_URL is not set
// (no .env.local with real keys). next.config.mjs works this out once and passes it in as
// PULSENET_DEMO, so the browser code knows too. `pnpm build` / Vercel never turn it on.
//
// Sign in with any password:
//   • any email            → operator (owner) dashboard at /dashboard
//   • an email starting with "admin" (e.g. admin@demo.test) at /admin → super-admin area
// The dashboards start filled with sample routers, plans, vouchers, agents, sessions,
// customers and payments. Browser console: pulsenetDemo.reset() restores the sample data.
// ─────────────────────────────────────────────────────────────────────────────

export const DEMO_MODE = process.env.PULSENET_DEMO === "1";
export const DEMO_ROLE_COOKIE = "pndemo-role"; // "out" | "operator" | "admin" — missing means operator

const OPERATOR_ID = "00000000-0000-4000-8000-0000000000b1";
const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const ADMIN_ID = "00000000-0000-4000-8000-000000000002";
const DAY = 86400000;

// ─── Server side: fake Supabase client for login, profiles and the admin operator list ───
type Row = Record<string, unknown>;
const now = Date.now();
const db: Record<string, Row[]> = {
  profiles: [
    { id: OWNER_ID, role: "owner", status: "active", operator_id: OPERATOR_ID, full_name: "Tolu Adeyemi", email: "tolu@demo.pulsenet.test" },
    { id: ADMIN_ID, role: "super_admin", status: "active", operator_id: null, full_name: "PulseNet Admin", email: "admin@demo.test" },
    { id: "op-owner-2", role: "owner", status: "active", operator_id: "op-2", full_name: "Chiamaka Obi" },
    { id: "op-owner-3", role: "owner", status: "active", operator_id: "op-3", full_name: "Babatunde Lawal-Williams" },
    { id: "op-owner-4", role: "owner", status: "active", operator_id: "op-4", full_name: "Ibrahim Sani" },
  ],
  operators: [
    { id: OPERATOR_ID, business_name: "CityLink WiFi", email: "tolu@demo.pulsenet.test", phone: "+234 803 555 0101", status: "active", created_at: new Date(now - 60 * DAY).toISOString() },
    { id: "op-2", business_name: "Obi Hotspot Services", email: "chiamaka@example.com", phone: "+234 806 555 0202", status: "active", created_at: new Date(now - 30 * DAY).toISOString() },
    { id: "op-3", business_name: "Lagos Island Estate Internet & Community Hotspot Limited", email: "babatunde.lawal-williams@example.com", phone: "+234 809 555 0303", status: "suspended", created_at: new Date(now - 12 * DAY).toISOString() },
    { id: "op-4", business_name: "Kano Market WiFi", email: "ibrahim@example.com", phone: "", status: "active", created_at: new Date(now - 3 * DAY).toISOString() },
  ],
};

type CookieAccess = { get: (name: string) => string | undefined; set?: (name: string, value: string) => void };

class DemoQuery {
  private filters: ((r: Row) => boolean)[] = [];
  private updateValues: Row | null = null;
  private single = false;
  private orderBy: { column: string; ascending: boolean } | null = null;
  constructor(private table: string) {}
  select() { return this; }
  update(values: Row) { this.updateValues = values; return this; }
  eq(column: string, value: unknown) { this.filters.push((r) => r[column] === value); return this; }
  order(column: string, options: { ascending?: boolean } = {}) { this.orderBy = { column, ascending: options.ascending !== false }; return this; }
  maybeSingle() { this.single = true; return this; }
  private run() {
    const rows = (db[this.table] ||= []).filter((r) => this.filters.every((f) => f(r)));
    if (this.updateValues) rows.forEach((r) => Object.assign(r, this.updateValues));
    if (this.orderBy) {
      const { column, ascending } = this.orderBy;
      rows.sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : 1) * (ascending ? 1 : -1));
    }
    const data = rows.map((r) => ({ ...r }));
    return { data: this.single ? data[0] ?? null : data, error: null };
  }
  then<T>(resolve: (value: { data: unknown; error: null }) => T, reject?: (reason: unknown) => T) {
    try { return Promise.resolve(this.run()).then(resolve, reject); } catch (e) { return Promise.reject(e).then(resolve, reject); }
  }
}

export function createDemoServerClient(cookies: CookieAccess) {
  const role = () => cookies.get(DEMO_ROLE_COOKIE) || "operator";
  const setRole = (value: string) => { try { cookies.set?.(DEMO_ROLE_COOKIE, value); } catch { /* server components cannot write cookies */ } };
  const userFor = (r: string) => (r === "out" ? null : { id: r === "admin" ? ADMIN_ID : OWNER_ID, email: r === "admin" ? "admin@demo.test" : "tolu@demo.pulsenet.test" });
  return {
    auth: {
      getUser: async () => ({ data: { user: userFor(role()) }, error: null }),
      signInWithPassword: async ({ email }: { email: string; password: string }) => {
        const next = email.toLowerCase().startsWith("admin") ? "admin" : "operator";
        setRole(next);
        return { data: { user: userFor(next), session: {} }, error: null };
      },
      signUp: async () => ({ data: { user: userFor("operator"), session: null }, error: null }),
      signOut: async () => { setRole("out"); return { error: null }; },
      exchangeCodeForSession: async () => ({ data: {}, error: null }),
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
      updateUser: async () => ({ data: { user: userFor(role()) }, error: null }),
    },
    from: (table: string) => new DemoQuery(table),
    rpc: async (name: string) => (name === "current_operator_id"
      ? { data: role() === "operator" ? OPERATOR_ID : null, error: null }
      : { data: null, error: { message: `Demo mode: function ${name} is not available.` } }),
  };
}

// ─── Browser side: sample data for the dashboards (stored in localStorage like the real test store) ───
const ago = (days: number, hours = 0) => now - days * DAY - hours * 3600000;
const PLANS = [
  { id: "pl-1", name: "1 Hour Quick", price: 100, duration: 1, unit: "hours", speed: 5, dataGb: null, devices: 1, active: true, createdAt: ago(40) },
  { id: "pl-2", name: "Daily Unlimited", price: 350, duration: 1, unit: "days", speed: 10, dataGb: null, devices: 1, active: true, createdAt: ago(40) },
  { id: "pl-3", name: "Weekly Student Saver Bundle", price: 1500, duration: 7, unit: "days", speed: 8, dataGb: 15, devices: 2, active: true, createdAt: ago(30) },
  { id: "pl-4", name: "Monthly Family", price: 7500, duration: 30, unit: "days", speed: 20, dataGb: 100, devices: 4, active: false, createdAt: ago(20) },
];
const ROUTERS = [
  { id: "rt-1", name: "Hostel Block A", site: "University of Lagos, Akoka", brand: "MikroTik", secret: "demo-secret-1", status: "online", users: 18, lastSeen: ago(0, 0.1), createdAt: ago(50) },
  { id: "rt-2", name: "Library Annex", site: "Akoka", brand: "MikroTik", secret: "demo-secret-2", status: "online", users: 7, lastSeen: ago(0, 0.2), createdAt: ago(45) },
  { id: "rt-3", name: "Cafeteria Rooftop Long-Range Access Point", site: "Yaba Tech main campus", brand: "Ubiquiti", secret: "demo-secret-3", status: "offline", users: 0, lastSeen: ago(1, 3), createdAt: ago(20) },
];
function voucherList() {
  const out: Row[] = [];
  const statuses = ["unused", "unused", "unused", "active", "used", "used", "expired", "disabled"];
  for (let i = 0; i < 24; i += 1) {
    out.push({ code: `PN-${(4821 + i * 37).toString(36).toUpperCase().padStart(4, "X")}-${(9177 + i * 53).toString(36).toUpperCase().padStart(4, "Q")}`, planId: PLANS[i % 3].id, batchId: i < 12 ? "bt-1" : "bt-2", status: statuses[i % statuses.length], createdAt: ago(i < 12 ? 10 : 2), expiresAt: null });
  }
  return out;
}

export function demoStoreSeed() {
  return {
    routers: ROUTERS,
    plans: PLANS,
    vouchers: voucherList(),
    batches: [
      { id: "bt-1", name: "December hostel batch", planId: "pl-1", qty: 12, createdAt: ago(10) },
      { id: "bt-2", name: "Library weekly", planId: "pl-2", qty: 12, createdAt: ago(2) },
    ],
    agents: [
      { id: "ag-1", name: "Musa Abdullahi", phone: "+234 802 555 0110", email: "musa@example.com", area: "Hostel Block A", rate: 10, batchId: "bt-1", active: true, createdAt: ago(9) },
      { id: "ag-2", name: "Grace Okonkwo-Adebayo", phone: "+234 805 555 0111", email: "grace.okonkwo-adebayo@example.com", area: "Library and Faculty of Engineering", rate: 7.5, batchId: null, active: false, createdAt: ago(5) },
    ],
    team: [
      { id: "tm-1", name: "Tolu Adeyemi", email: "tolu@demo.pulsenet.test", role: "owner", status: "active", createdAt: ago(60) },
      { id: "tm-2", name: "Kemi Balogun", email: "kemi@example.com", role: "staff", status: "invited", createdAt: ago(1) },
    ],
    settings: { branding: { businessName: "CityLink WiFi", title: "CityLink WiFi", message: "Fast Wi-Fi across campus. Enter your voucher code to get online.", button: "Connect", support: "Call +234 803 555 0101" } },
    profile: { name: "CityLink WiFi", email: "tolu@demo.pulsenet.test", phone: "+234 803 555 0101", country: "Nigeria", currency: "NGN", timezone: "Africa/Lagos", address: "12 Herbert Macaulay Way, Yaba, Lagos" },
  };
}

// Sessions, customers and payments come from the routers in the real product; the test store
// always returns empty lists. In demo mode (and the public live demo) these samples fill those pages.
export const SAMPLE_SESSIONS = [
  { id: "ss-1", voucher: "PN-3PH-7E9", device: "Tecno Spark 10 (A4:5E:60:11:22:33)", ip: "10.5.50.21", router: "Hostel Block A", plan: "Daily Unlimited", duration: "2h 14m", down: "1.2 GB", up: "84 MB" },
  { id: "ss-2", voucher: "PN-3QK-7GD", device: "iPhone 13", ip: "10.5.50.34", router: "Library Annex", plan: "1 Hour Quick", duration: "38m", down: "310 MB", up: "12 MB" },
  { id: "ss-3", voucher: "PN-3RR-7HL", device: "HP EliteBook 840 G5", ip: "10.5.50.40", router: "Hostel Block A", plan: "Weekly Student Saver Bundle", duration: "5h 02m", down: "3.8 GB", up: "420 MB" },
];
export const SAMPLE_CUSTOMERS = [
  { id: "cu-1", name: "Chinonso Eze", phone: "+234 810 555 0201", device: "Tecno Spark 10", lastVoucher: "PN-3PH-7E9", spent: 4200, dataMb: 18400, firstSeen: ago(25), lastSeen: ago(0, 1), status: "online" },
  { id: "cu-2", name: "Aisha Mohammed-Bello", phone: "+234 811 555 0202", device: "iPhone 13", lastVoucher: "PN-3QK-7GD", spent: 900, dataMb: 2100, firstSeen: ago(6), lastSeen: ago(0, 2), status: "offline" },
  { id: "cu-3", name: "Unknown device", phone: "", device: "A4:5E:60:99:88:77", lastVoucher: "PN-3SY-7IT", spent: 100, dataMb: 140, firstSeen: ago(1), lastSeen: ago(1), status: "blocked" },
];
export const SAMPLE_PAYMENTS = [
  { id: "py-1", reference: "PSK_8f3a91c2d4", customer: "Chinonso Eze", plan: "Daily Unlimited", amount: 350, method: "Card", status: "successful", createdAt: ago(0, 1) },
  { id: "py-2", reference: "PSK_77b210aa9e", customer: "Aisha Mohammed-Bello", plan: "Weekly Student Saver Bundle", amount: 1500, method: "Transfer", status: "successful", createdAt: ago(1, 4) },
  { id: "py-3", reference: "PSK_1c90ffe032", customer: "Chinonso Eze", plan: "1 Hour Quick", amount: 100, method: "Card", status: "failed", createdAt: ago(2, 2) },
  { id: "py-4", reference: "PSK_5d61aa7b11", customer: "Unknown device", plan: "1 Hour Quick", amount: 100, method: "Transfer", status: "pending", createdAt: ago(3, 6) },
  { id: "py-5", reference: "PSK_a0e4c3d8f2", customer: "Aisha Mohammed-Bello", plan: "Daily Unlimited", amount: 350, method: "Card", status: "successful", createdAt: ago(5, 1) },
];
export const DEMO_SESSIONS = DEMO_MODE ? SAMPLE_SESSIONS : [];
export const DEMO_CUSTOMERS = DEMO_MODE ? SAMPLE_CUSTOMERS : [];
export const DEMO_PAYMENTS = DEMO_MODE ? SAMPLE_PAYMENTS : [];

// Local testing (DEMO_MODE): a business detail page for the admin without Supabase.
export function demoOperatorDetail(id: string) {
  const o = db.operators.find((x) => x.id === id);
  if (!o) return null;
  const sample = id === OPERATOR_ID;
  const seed = demoStoreSeed();
  const owner = db.profiles.find((p) => p.operator_id === id && p.role === "owner");
  const vouchers = { unused: 0, active: 0, used: 0, expired: 0, disabled: 0 } as Record<string, number>;
  if (sample) seed.vouchers.forEach((v) => { vouchers[v.status as string] += 1; });
  const paid = sample ? SAMPLE_PAYMENTS.filter((p) => p.status === "successful") : [];
  const revenue = paid.reduce((t, p) => t + p.amount, 0);
  return {
    business: { id, name: o.business_name, email: o.email, phone: o.phone, country: "Nigeria", currency: "NGN", timezone: "Africa/Lagos", address: sample ? seed.profile.address : "", status: o.status, createdAt: new Date(o.created_at as string).getTime(), owner: owner ? { name: owner.full_name, email: owner.email || o.email, phone: o.phone } : null },
    totals: {
      routers: sample ? seed.routers.length : 0, routersOnline: sample ? seed.routers.filter((r) => r.status === "online").length : 0,
      usersOnline: sample ? seed.routers.reduce((t, r) => t + r.users, 0) : 0, sessionsLive: sample ? SAMPLE_SESSIONS.length : 0,
      customers: sample ? SAMPLE_CUSTOMERS.length : 0, plans: sample ? seed.plans.length : 0, plansActive: sample ? seed.plans.filter((p) => p.active).length : 0,
      batches: sample ? seed.batches.length : 0, agents: sample ? seed.agents.length : 0, vouchers,
      revenueTotal: revenue, revenue30d: revenue, revenueMonth: revenue, payments: paid.length,
      lastPaymentAt: paid[0]?.createdAt ?? null, lastRouterSeenAt: sample ? seed.routers[0].lastSeen : null,
    },
    team: sample ? seed.team.map((t) => ({ id: t.id, name: t.name, email: t.email, role: t.role, status: t.status, joinedAt: t.createdAt, invited: t.status === "invited" })) : owner ? [{ id: owner.id, name: owner.full_name, email: owner.email || o.email, role: "owner", status: "active", joinedAt: new Date(o.created_at as string).getTime(), invited: false }] : [],
    routers: sample ? seed.routers.map((r) => ({ id: r.id, name: r.name, site: r.site, brand: r.brand, status: r.status, users: r.users, lastSeen: r.lastSeen, ip: "", createdAt: r.createdAt })) : [],
    plans: sample ? seed.plans.map((p) => ({ id: p.id, name: p.name, price: p.price, duration: p.duration, unit: p.unit, speed: p.speed, dataGb: p.dataGb, active: p.active })) : [],
    payments: sample ? SAMPLE_PAYMENTS.map((p) => ({ id: p.id, reference: p.reference, gateway: "paystack", amount: p.amount, method: p.method.toLowerCase(), status: p.status, at: p.createdAt })) : [],
    subscription: id === "op-4"
      ? { plan: "Growth (₦25,000/month)", planId: "sp-growth", status: "trial", cycle: "monthly", renewsAt: now + 4 * DAY, effective: "trial" as const }
      : { plan: "Starter (₦10,000/month)", planId: "sp-starter", status: "active", cycle: "monthly", renewsAt: now + 12 * DAY, effective: "active" as const },
    invoices: sample
      ? [{ id: "in-2", number: "PN-2026-0015", amount: 25000, status: "open" as const, issuedAt: ago(1), paidAt: null, planId: "sp-growth", cycle: "monthly", method: null, reference: null },
         { id: "in-1", number: "PN-2026-0012", amount: 10000, status: "paid" as const, issuedAt: ago(18), paidAt: ago(17), planId: "sp-starter", cycle: "monthly", method: "transfer", reference: "GTB-4471" }]
      : [],
    activity: sample ? [
      { id: 2, action: "vouchers.generate", details: { quantity: 12 }, by: "Tolu Adeyemi", at: ago(2) },
      { id: 1, action: "router.create", details: {}, by: "Tolu Adeyemi", at: ago(20) },
    ] : [],
  };
}

// Local testing: router health across businesses without Supabase.
export function demoRouterHealth() {
  const seed = demoStoreSeed();
  const fresh = 15 * 60 * 1000;
  const rows = seed.routers.map((r) => ({ r, opId: OPERATOR_ID }));
  const extra = [
    { id: "rt-x1", name: "Gate House", site: "Lekki Phase 1", brand: "MikroTik", status: "offline", users: 0, lastSeen: now - 3 * 3600000 - 20 * 60000, createdAt: ago(40), opId: "op-2" },
    { id: "rt-x2", name: "Main Hall", site: "Ikeja", brand: "MikroTik", status: "online", users: 11, lastSeen: now - 2 * 60000, createdAt: ago(30), opId: "op-2" },
    { id: "rt-x3", name: "Stall 12", site: "Kano Market", brand: "MikroTik", status: "offline", users: 0, lastSeen: null, createdAt: ago(3), opId: "op-4" },
  ];
  const opName = (id: string) => db.operators.find((o) => o.id === id);
  const shape = (x: { id: string; name: string; site: string; brand: string; status: string; users: number; lastSeen: number | null; createdAt: number }, opId: string) => {
    const health = !x.lastSeen ? "never" : x.status === "online" && now - x.lastSeen <= fresh ? "online" : "offline";
    const o = opName(opId);
    return { id: x.id, name: x.name, site: x.site, brand: x.brand, ip: "", users: health === "online" ? x.users : 0, lastSeen: x.lastSeen, createdAt: x.createdAt, health, business: { id: opId, name: (o?.business_name || "Unknown business") as string, suspended: o?.status === "suspended" } };
  };
  return [...rows.map(({ r, opId }) => shape(r as never, opId)), ...extra.filter((x) => opName(x.opId)).map((x) => shape(x, x.opId))];
}

// Local testing: activity log, support search and voucher lookup without Supabase.
export function demoActivity(operator?: string | null): ActivityEntry[] {
  const city = String(db.operators.find((o) => o.id === OPERATOR_ID)?.business_name || "CityLink WiFi");
  const obi = String(db.operators.find((o) => o.id === "op-2")?.business_name || "Obi Hotspot Services");
  const all = [
    { id: 9, action: "voucher.disable", details: { name: "PN-3QK-7GD" }, by: "Tolu Adeyemi", at: now - 40 * 60000, businessId: OPERATOR_ID, business: city },
    { id: 8, action: "plan.update", details: { name: "Daily Unlimited", changes: { price_kobo: [30000, 35000] } }, by: "Tolu Adeyemi", at: ago(0, 5), businessId: OPERATOR_ID, business: city },
    { id: 7, action: "business.suspend", details: {}, by: "PulseNet Admin (PulseNet)", at: ago(1), businessId: "op-3", business: String(db.operators.find((o) => o.id === "op-3")?.business_name || "") },
    { id: 6, action: "member.invite", details: { name: "kemi@citylink.ng", role: "agent" }, by: "Tolu Adeyemi", at: ago(2), businessId: OPERATOR_ID, business: city },
    { id: 5, action: "vouchers.generate", details: { quantity: 12 }, by: "Tolu Adeyemi", at: ago(2, 3), businessId: OPERATOR_ID, business: city },
    { id: 4, action: "plan.create", details: { name: "Weekend Pass" }, by: "Chiamaka Obi", at: ago(4), businessId: "op-2", business: obi },
    { id: 3, action: "settings.update", details: { changes: { branding: true } }, by: "Chiamaka Obi", at: ago(6), businessId: "op-2", business: obi },
    { id: 2, action: "router.create", details: {}, by: "Chiamaka Obi", at: ago(30), businessId: "op-2", business: obi },
    { id: 1, action: "router.create", details: {}, by: "Tolu Adeyemi", at: ago(20), businessId: OPERATOR_ID, business: city },
  ];
  return all.filter((e) => !operator || e.businessId === operator);
}

export function demoSearch(query: string) {
  const q = query.trim().toLowerCase();
  const seed = demoStoreSeed();
  const has = (...v: unknown[]) => v.some((x) => String(x ?? "").toLowerCase().includes(q));
  const name = (id: string) => db.operators.find((o) => o.id === id)?.business_name || "";
  if (q.length < 2) return { businesses: [], people: [], invites: [], vouchers: [], payments: [], routers: [] };
  return {
    businesses: db.operators.filter((o) => has(o.business_name, o.email, o.phone)).map((o) => ({ id: o.id, name: o.business_name, email: o.email, phone: o.phone, status: o.status })),
    people: db.profiles.filter((p) => p.operator_id && has(p.full_name, (p as { email?: string }).email)).map((p) => ({ id: p.id, name: p.full_name, email: (p as { email?: string }).email || "", phone: "", role: p.role, status: p.status, businessId: p.operator_id, business: name(p.operator_id as string) })),
    invites: seed.team.filter((t) => t.status === "invited" && has(t.email)).map((t) => ({ id: t.id, email: t.email, role: t.role, at: t.createdAt, businessId: OPERATOR_ID, business: name(OPERATOR_ID) })),
    vouchers: seed.vouchers.filter((v) => String(v.code).toLowerCase() === q || (q.length >= 4 && String(v.code).toLowerCase().startsWith(q))).slice(0, 8).map((v) => ({ code: v.code, status: v.status, businessId: OPERATOR_ID, business: name(OPERATOR_ID) })),
    payments: SAMPLE_PAYMENTS.filter((p) => has(p.reference)).map((p) => ({ id: p.id, reference: p.reference, amount: p.amount, status: p.status, at: p.createdAt, businessId: OPERATOR_ID, business: name(OPERATOR_ID) })),
    routers: demoRouterHealth().filter((r) => has(r.name)).map((r) => ({ id: r.id, name: r.name, site: r.site, health: r.health, lastSeen: r.lastSeen, businessId: r.business.id, business: r.business.name })),
  };
}

export function demoVoucher(code: string) {
  const seed = demoStoreSeed();
  const v = seed.vouchers.find((x) => x.code === code.trim().toUpperCase());
  if (!v) return null;
  const plan = seed.plans.find((p) => p.id === v.planId);
  const batch = seed.batches.find((b) => b.id === v.batchId);
  const agent = seed.agents.find((a) => a.batchId === v.batchId);
  const session = SAMPLE_SESSIONS.find((s) => s.voucher === v.code);
  const o = db.operators.find((x) => x.id === OPERATOR_ID);
  return {
    code: v.code, status: v.status, createdAt: v.createdAt, redeemedAt: session ? now - 2 * 3600000 : null, expiresAt: v.expiresAt ?? null,
    business: o ? { id: o.id, name: o.business_name, status: o.status, phone: o.phone } : null,
    plan: plan ? { name: plan.name, price: plan.price, duration: plan.duration, unit: plan.unit, speed: plan.speed, dataGb: plan.dataGb, devices: plan.devices, active: plan.active } : null,
    batch: batch ? { name: batch.name, at: batch.createdAt } : null,
    agent: agent ? { name: agent.name, phone: agent.phone } : null,
    sessions: session ? [{ start: now - 2 * 3600000, stop: null, mac: "A4:5E:60:11:22:33", ip: session.ip, down: 1.2e9, up: 8.4e7, cause: null, router: session.router }] : [],
    payments: [],
  };
}
export const DEMO_OPERATOR_ID = OPERATOR_ID;

// Local testing: the admin payments overview without Supabase.
export function demoPaymentsOverview() {
  const name = (id: string) => String(db.operators.find((o) => o.id === id)?.business_name || "");
  // A steady month of sales for two businesses, plus the sample payments.
  const pays = [
    ...SAMPLE_PAYMENTS.map((p) => ({ ...p, businessId: OPERATOR_ID })),
    ...Array.from({ length: 30 }, (_, i) => ({ id: `dp-${i}`, reference: `PSK_d${(1000 + i * 37).toString(16)}`, customer: "", plan: "", amount: [350, 1500, 100, 350, 5000][i % 5] * (1 + (i % 3)), method: i % 4 ? "Card" : "Transfer", status: i % 11 === 5 ? "failed" : "successful", createdAt: now - (i + 1) * DAY + (i % 7) * 3600000, businessId: i % 3 ? OPERATOR_ID : "op-2" })),
  ];
  const ok = pays.filter((p) => p.status === "successful");
  const since = (days: number) => ok.filter((p) => p.createdAt >= now - days * DAY);
  const total = (l: typeof ok) => ({ amount: l.reduce((t, p) => t + p.amount, 0), count: l.length });
  const lagosDay = (t: number) => new Date(t + 3600000).toISOString().slice(0, 10);
  const days = Array.from({ length: 30 }, (_, i) => lagosDay(now - (29 - i) * DAY));
  const month = since(30);
  const byBiz = new Map<string, { amount: number; count: number }>();
  month.forEach((p) => { const b = byBiz.get(p.businessId) || { amount: 0, count: 0 }; b.amount += p.amount; b.count += 1; byBiz.set(p.businessId, b); });
  const tried = pays.filter((p) => p.status !== "pending" && p.createdAt >= now - 30 * DAY);
  return {
    customers: {
      today: total(since(1)), week: total(since(7)), month: total(month), prevMonth: 41200,
      failed30d: tried.filter((p) => p.status === "failed").length, pending: pays.filter((p) => p.status === "pending").length,
      failRate: tried.length ? tried.filter((p) => p.status === "failed").length / tried.length : 0, fees30d: 0,
      daily: days.map((d) => { const l = ok.filter((p) => lagosDay(p.createdAt) === d); return { day: d, amount: l.reduce((t, p) => t + p.amount, 0), count: l.length }; }),
      top: Array.from(byBiz.entries()).sort((a, b) => b[1].amount - a[1].amount).map(([id, v]) => ({ id, name: name(id), ...v })),
      methods: month.reduce((m, p) => ({ ...m, [p.method.toLowerCase()]: (m[p.method.toLowerCase()] || 0) + p.amount }), {} as Record<string, number>),
      recent: pays.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 25).map((p) => ({ id: p.id, reference: p.reference, amount: p.amount, status: p.status, method: p.method.toLowerCase(), gateway: "paystack", at: p.createdAt, businessId: p.businessId, business: name(p.businessId) })),
    },
    pulsenet: {
      monthly: 35000, byStatus: { trial: 1, active: 2, past_due: 1, cancelled: 0 }, noSubscription: 0,
      byPlan: [{ name: "Starter", price: 10000, active: 1, trial: 1 }, { name: "Growth", price: 25000, active: 1, trial: 0 }, { name: "Pro", price: 50000, active: 0, trial: 0 }],
      invoices: { paid: { count: 5, amount: 110000 }, open: { count: 1, amount: 10000 } }, paid30d: 35000,
      trialsEnding: [{ id: "op-4", name: name("op-4"), at: now + 4 * DAY }],
      overdue: [{ id: "op-3", name: name("op-3"), plan: "Starter", amount: 10000, since: now - 9 * DAY }],
      recentInvoices: [
        { id: "in-3", number: "PN-2026-0014", amount: 10000, status: "open", issuedAt: now - 9 * DAY, paidAt: null, businessId: "op-3", business: name("op-3") },
        { id: "in-2", number: "PN-2026-0013", amount: 25000, status: "paid", issuedAt: now - 12 * DAY, paidAt: now - 12 * DAY, businessId: "op-2", business: name("op-2") },
        { id: "in-1", number: "PN-2026-0012", amount: 10000, status: "paid", issuedAt: ago(18), paidAt: ago(17), businessId: OPERATOR_ID, business: name(OPERATOR_ID) },
      ],
    },
  };
}

// Local testing: PulseNet plans and billing settings for the admin, kept in memory.
const demoBillingAdmin = { plans: sampleBilling().plans, settings: { trialDays: 14, graceDays: 7, trialPlanCode: "growth", onlineFeePercent: 0, bankDetails: "PlugNet Enterprise · Example Bank · 0123456789" } };
export function getDemoBillingAdmin() { return demoBillingAdmin; }
