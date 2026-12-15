import { ACTIVITY_GROUPS } from "./activityLabels";
import { effectiveOf, mapInvoice, mapPlan, type BillingPlan, type PlatformBillingSettings } from "./billing";

// Server-side data for the PulseNet platform admin (super_admin and support).
// Row-level security lets platform staff read every business; router secrets are never read here.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const naira = (kobo: unknown) => Math.round(Number(kobo || 0)) / 100;
const ms = (t: unknown) => (t ? new Date(t as string).getTime() : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class AdminError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** Signed-in platform staff only. Returns their role. */
export async function requirePlatform(db: Db, needSuperAdmin = false) {
  const { data: { user } } = await db.auth.getUser();
  if (!user) throw new AdminError("Please sign in again.", 401);
  const { data: me } = await db.from("profiles").select("role,status").eq("id", user.id).maybeSingle();
  const ok = me?.status === "active" && (me.role === "super_admin" || (!needSuperAdmin && me.role === "support"));
  if (!ok) throw new AdminError(needSuperAdmin ? "Only a super admin can do this." : "Platform staff only.", 403);
  return { userId: user.id as string, role: me.role as "super_admin" | "support" };
}

function check(error: { message?: string } | null) {
  if (error) throw new AdminError(error.message || "Could not load this business.", 500);
}

export async function loadOperatorDetail(db: Db, id: string) {
  if (!UUID.test(id)) throw new AdminError("Business not found.", 404);
  const one = await db.from("operators").select("id,business_name,email,phone,country,currency,timezone,address,status,created_at").eq("id", id).maybeSingle();
  check(one.error);
  if (!one.data) throw new AdminError("Business not found.", 404);
  const o = one.data as Row;

  const [summary, people, invites, routers, plans, payments, sub, invoices, activity] = await Promise.all([
    db.rpc("admin_operator_summary", { p_operator: id }),
    db.from("profiles").select("id,full_name,email,phone,role,status,created_at").eq("operator_id", id).order("created_at", { ascending: true }),
    db.from("invites").select("id,email,role,created_at,accepted_at").eq("operator_id", id).is("accepted_at", null).order("created_at", { ascending: false }),
    db.from("routers").select("id,name,site,brand,status,users_online,last_seen_at,public_ip,created_at").eq("operator_id", id).order("created_at", { ascending: true }),
    db.from("plans").select("id,name,price_kobo,duration_value,duration_unit,speed_mbps,data_cap_gb,active").eq("operator_id", id).order("price_kobo", { ascending: true }),
    db.from("payments").select("id,reference,gateway,amount_kobo,method,status,paid_at,created_at").eq("operator_id", id).order("created_at", { ascending: false }).limit(10),
    db.from("subscriptions").select("plan_id,status,renews_at,cycle,updated_at").eq("operator_id", id).maybeSingle(),
    db.from("invoices").select("*").eq("operator_id", id).order("issued_at", { ascending: false }).limit(10),
    db.from("audit_logs").select("id,user_id,action,details,created_at").eq("operator_id", id).order("created_at", { ascending: false }).limit(15),
  ]);
  [summary, people, invites, routers, plans, payments, sub, invoices, activity].forEach((r) => check(r.error));

  let planName = "";
  if (sub.data?.plan_id) {
    const p = await db.from("subscription_plans").select("name,price_kobo").eq("id", sub.data.plan_id).maybeSingle();
    planName = p.data ? `${p.data.name} (₦${naira(p.data.price_kobo).toLocaleString("en-NG")}/month)` : "";
  }
  const grace = await db.from("platform_settings").select("grace_days").eq("id", true).maybeSingle();
  const graceDays = Number(grace.data?.grace_days ?? 7);
  const names = new Map(((people.data || []) as Row[]).map((p) => [p.id, p.full_name || p.email]));
  const owner = ((people.data || []) as Row[]).find((p) => p.role === "owner");
  const s = (summary.data || {}) as Row;

  return {
    business: {
      id: o.id, name: o.business_name, email: o.email, phone: o.phone, country: o.country, currency: o.currency,
      timezone: o.timezone, address: o.address, status: o.status, createdAt: ms(o.created_at),
      owner: owner ? { name: owner.full_name, email: owner.email, phone: owner.phone } : null,
    },
    totals: {
      routers: Number(s.routers_total || 0), routersOnline: Number(s.routers_online || 0), usersOnline: Number(s.users_online || 0),
      sessionsLive: Number(s.sessions_live || 0), customers: Number(s.customers || 0), plans: Number(s.plans || 0),
      plansActive: Number(s.plans_active || 0), batches: Number(s.batches || 0), agents: Number(s.agents || 0),
      vouchers: { unused: 0, active: 0, used: 0, expired: 0, disabled: 0, ...(s.vouchers || {}) } as Record<string, number>,
      revenueTotal: naira(s.revenue_total_kobo), revenue30d: naira(s.revenue_30d_kobo), revenueMonth: naira(s.revenue_month_kobo),
      payments: Number(s.payments_count || 0), lastPaymentAt: ms(s.last_payment_at), lastRouterSeenAt: ms(s.last_router_seen_at),
    },
    team: [
      ...((people.data || []) as Row[]).map((p) => ({ id: p.id, name: p.full_name, email: p.email, role: p.role, status: p.status, joinedAt: ms(p.created_at), invited: false })),
      ...((invites.data || []) as Row[]).map((i) => ({ id: i.id, name: "", email: i.email, role: i.role, status: "invited", joinedAt: ms(i.created_at), invited: true })),
    ],
    routers: ((routers.data || []) as Row[]).map((r) => ({
      id: r.id, name: r.name, site: r.site, brand: r.brand, status: r.status, users: r.users_online, lastSeen: ms(r.last_seen_at), ip: r.public_ip || "", createdAt: ms(r.created_at),
    })),
    plans: ((plans.data || []) as Row[]).map((p) => ({
      id: p.id, name: p.name, price: naira(p.price_kobo), duration: Number(p.duration_value), unit: p.duration_unit, speed: p.speed_mbps, dataGb: p.data_cap_gb, active: p.active,
    })),
    payments: ((payments.data || []) as Row[]).map((p) => ({
      id: p.id, reference: p.reference, gateway: p.gateway, amount: naira(p.amount_kobo), method: p.method, status: p.status, at: ms(p.paid_at || p.created_at),
    })),
    subscription: sub.data ? { plan: planName, planId: (sub.data.plan_id || null) as string | null, status: sub.data.status as string, cycle: (sub.data.cycle || "monthly") as string, renewsAt: ms(sub.data.renews_at), effective: effectiveOf(sub.data.status, ms(sub.data.renews_at), graceDays) } : null,
    invoices: ((invoices.data || []) as Row[]).map(mapInvoice),
    activity: ((activity.data || []) as Row[]).map((a) => ({ id: a.id, action: a.action, details: a.details, by: names.get(a.user_id) || "", at: ms(a.created_at) })),
  };
}
export type OperatorDetail = Awaited<ReturnType<typeof loadOperatorDetail>>;

/** A router counts as online only if it reported in within this window (sync_accounting runs every minute). */
export const ROUTER_FRESH_MS = 15 * 60 * 1000;
export type RouterHealth = "online" | "offline" | "never";

export function routerHealth(status: string, lastSeen: number | null, now = Date.now()): RouterHealth {
  if (!lastSeen) return "never";
  return status === "online" && now - lastSeen <= ROUTER_FRESH_MS ? "online" : "offline";
}

/** Every router on the platform with its business, for the admin's router health page. */
export async function loadRouterHealth(db: Db) {
  const [routers, operators] = await Promise.all([
    db.from("routers").select("id,operator_id,name,site,brand,status,users_online,last_seen_at,public_ip,created_at").order("created_at", { ascending: true }).limit(5000),
    db.from("operators").select("id,business_name,status").limit(5000),
  ]);
  check(routers.error); check(operators.error);
  const biz = new Map(((operators.data || []) as Row[]).map((o) => [o.id, o]));
  const now = Date.now();
  return ((routers.data || []) as Row[]).map((r) => {
    const lastSeen = ms(r.last_seen_at);
    const health = routerHealth(r.status, lastSeen, now);
    const o = biz.get(r.operator_id);
    return {
      id: r.id as string, name: r.name as string, site: (r.site || "") as string, brand: (r.brand || "") as string,
      ip: (r.public_ip || "") as string, users: health === "online" ? Number(r.users_online || 0) : 0,
      lastSeen, createdAt: ms(r.created_at), health,
      business: { id: r.operator_id as string, name: (o?.business_name || "Unknown business") as string, suspended: o?.status === "suspended" },
    };
  });
}
export type RouterHealthRow = Awaited<ReturnType<typeof loadRouterHealth>>[number];

// ---------------------------------------------------------------- Activity log

/** Newest first, 50 at a time. `before` = the id of the last entry already shown. */
export async function loadActivity(db: Db, opts: { operator?: string | null; group?: string | null; before?: number | null; limit?: number } = {}) {
  let q = db.from("audit_logs").select("id,operator_id,user_id,action,details,created_at");
  if (opts.operator) { if (!UUID.test(opts.operator)) throw new AdminError("Business not found.", 404); q = q.eq("operator_id", opts.operator); }
  const group = ACTIVITY_GROUPS.find((g) => g.id === opts.group);
  if (group) q = q.in("action", group.actions);
  if (opts.before) q = q.lt("id", opts.before);
  const limit = Math.min(Math.max(opts.limit || 50, 1), 200);
  const res = await q.order("id", { ascending: false }).limit(limit + 1);
  check(res.error);
  const rows = (res.data || []) as Row[];
  const more = rows.length > limit;
  const page = rows.slice(0, limit);
  const userIds = Array.from(new Set(page.map((r) => r.user_id).filter(Boolean)));
  const opIds = Array.from(new Set(page.map((r) => r.operator_id).filter(Boolean)));
  const [people, ops] = await Promise.all([
    userIds.length ? db.from("profiles").select("id,full_name,email,role").in("id", userIds) : { data: [], error: null },
    opIds.length ? db.from("operators").select("id,business_name").in("id", opIds) : { data: [], error: null },
  ]);
  const who = new Map(((people.data || []) as Row[]).map((p) => [p.id, p]));
  const biz = new Map(((ops.data || []) as Row[]).map((o) => [o.id, o.business_name]));
  return {
    more,
    entries: page.map((r) => {
      const p = who.get(r.user_id);
      const staff = p && (p.role === "super_admin" || p.role === "support");
      return {
        id: Number(r.id), action: r.action as string, details: (r.details || {}) as Record<string, unknown>,
        by: p ? `${p.full_name || p.email || "Someone"}${staff ? " (PulseNet)" : ""}` : "",
        at: ms(r.created_at), businessId: r.operator_id as string | null, business: (biz.get(r.operator_id) || "") as string,
      };
    }),
  };
}

// ---------------------------------------------------------------- Support tools
export async function adminSearch(db: Db, query: string) {
  const q = String(query || "").trim().slice(0, 100);
  const empty = { businesses: [], people: [], invites: [], vouchers: [], payments: [], routers: [] };
  if (q.length < 2) return empty;
  const { data, error } = await db.rpc("admin_search", { p_query: q });
  check(error);
  const d = { ...empty, ...((data || {}) as Row) } as Row;
  return {
    businesses: (d.businesses as Row[]).map((o) => ({ id: o.id, name: o.name, email: o.email, phone: o.phone, status: o.status })),
    people: (d.people as Row[]).map((p) => ({ id: p.id, name: p.name, email: p.email, phone: p.phone, role: p.role, status: p.status, businessId: p.operator_id, business: p.business })),
    invites: (d.invites as Row[]).map((i) => ({ id: i.id, email: i.email, role: i.role, at: ms(i.created_at), businessId: i.operator_id, business: i.business })),
    vouchers: (d.vouchers as Row[]).map((v) => ({ code: v.code, status: v.status, businessId: v.operator_id, business: v.business })),
    payments: (d.payments as Row[]).map((p) => ({ id: p.id, reference: p.reference, amount: naira(p.amount_kobo), status: p.status, at: ms(p.paid_at || p.created_at), businessId: p.operator_id, business: p.business })),
    routers: (d.routers as Row[]).map((r) => ({ id: r.id, name: r.name, site: r.site, health: routerHealth(r.status, ms(r.last_seen_at)), lastSeen: ms(r.last_seen_at), businessId: r.operator_id, business: r.business })),
  };
}
export type SearchResults = Awaited<ReturnType<typeof adminSearch>>;

export async function voucherLookup(db: Db, code: string) {
  const c = String(code || "").trim().toUpperCase().slice(0, 40);
  if (!c) throw new AdminError("Enter a voucher code.", 400);
  const { data, error } = await db.rpc("admin_voucher_lookup", { p_code: c });
  check(error);
  if (!data) throw new AdminError(`No voucher with the code ${c}.`, 404);
  const v = data as Row;
  return {
    code: v.code as string, status: v.status as string, createdAt: ms(v.created_at), redeemedAt: ms(v.redeemed_at), expiresAt: ms(v.expires_at),
    business: v.business ? { id: v.business.id, name: v.business.name, status: v.business.status, phone: v.business.phone } : null,
    plan: v.plan ? { name: v.plan.name, price: naira(v.plan.price_kobo), duration: Number(v.plan.duration_value), unit: v.plan.duration_unit, speed: v.plan.speed_mbps, dataGb: v.plan.data_cap_gb, devices: v.plan.devices, active: v.plan.active } : null,
    batch: v.batch ? { name: v.batch.name, at: ms(v.batch.created_at) } : null,
    agent: v.agent ? { name: v.agent.name, phone: v.agent.phone } : null,
    sessions: ((v.sessions || []) as Row[]).map((s) => ({ start: ms(s.started_at), stop: ms(s.stopped_at), mac: s.mac_address, ip: s.ip, down: Number(s.bytes_down || 0), up: Number(s.bytes_up || 0), cause: s.terminate_cause, router: s.router })),
    payments: ((v.payments || []) as Row[]).map((p) => ({ reference: p.reference, amount: naira(p.amount_kobo), status: p.status, method: p.method, at: ms(p.paid_at || p.created_at) })),
  };
}
export type VoucherLookup = Awaited<ReturnType<typeof voucherLookup>>;

/** Why a customer's code may not be working, in plain words. */
export function voucherAdvice(v: VoucherLookup) {
  if (v.business?.status === "suspended") return "This business is suspended on PulseNet, so its vouchers are not accepted.";
  if (v.status === "disabled") return "The business disabled this voucher. They can re-enable it on their Vouchers page.";
  if (v.status === "expired") return "This voucher has expired. The customer needs a new one.";
  if (v.status === "used") return "This voucher has been used up. The customer needs a new one.";
  if (v.plan && !v.plan.active) return "The plan behind this voucher is switched off, which can stop it working. The business can switch the plan back on.";
  if (v.status === "active") return "This voucher is in use. If it is in use on another device, the plan's device limit may be stopping a second login.";
  return "This voucher is unused and should work. Check the customer is typing it exactly, and that the router is online.";
}

// ---------------------------------------------------------------- Payments overview
export async function loadPaymentsOverview(db: Db) {
  const { data, error } = await db.rpc("admin_payments_overview");
  check(error);
  const c = ((data || {}) as Row).customers || {};
  const p = ((data || {}) as Row).pulsenet || {};
  const sum = (x: Row | undefined) => ({ amount: naira(x?.kobo), count: Number(x?.count || 0) });
  const tried = Number(c.tried_30d || 0);
  return {
    customers: {
      today: sum(c.today), week: sum(c.week), month: sum(c.month), prevMonth: naira(c.prev_month),
      failed30d: Number(c.failed_30d || 0), pending: Number(c.pending || 0),
      failRate: tried ? Number(c.failed_30d || 0) / tried : 0, fees30d: naira(c.fees_30d),
      daily: ((c.daily || []) as Row[]).map((d) => ({ day: String(d.day).slice(0, 10), amount: naira(d.kobo), count: Number(d.count || 0) })),
      top: ((c.top || []) as Row[]).map((t) => ({ id: t.id as string, name: (t.name || "Unnamed business") as string, amount: naira(t.kobo), count: Number(t.count || 0) })),
      methods: Object.fromEntries(Object.entries((c.methods || {}) as Row).map(([k, v]) => [k, naira(v)])) as Record<string, number>,
      recent: ((c.recent || []) as Row[]).map((r) => ({ id: r.id as string, reference: r.reference as string, amount: naira(r.amount_kobo), status: r.status as string, method: (r.method || "") as string, gateway: (r.gateway || "") as string, at: ms(r.at), businessId: r.operator_id as string, business: (r.business || "") as string })),
    },
    pulsenet: {
      monthly: naira(p.monthly_kobo),
      byStatus: { trial: 0, active: 0, past_due: 0, cancelled: 0, ...((p.by_status || {}) as Record<string, number>) },
      noSubscription: Number(p.no_subscription || 0),
      byPlan: ((p.by_plan || []) as Row[]).map((x) => ({ name: x.name as string, price: naira(x.price_kobo), active: Number(x.active || 0), trial: Number(x.trial || 0) })),
      invoices: Object.fromEntries(Object.entries((p.invoices || {}) as Row).map(([k, v]) => [k, { count: Number(v.count || 0), amount: naira(v.kobo) }])) as Record<string, { count: number; amount: number }>,
      paid30d: naira(p.paid_30d_kobo),
      trialsEnding: ((p.trials_ending || []) as Row[]).map((t) => ({ id: t.id as string, name: t.name as string, at: ms(t.renews_at) })),
      overdue: ((p.overdue || []) as Row[]).map((t) => ({ id: t.id as string, name: t.name as string, plan: (t.plan || "") as string, amount: naira(t.price_kobo), since: ms(t.renews_at) })),
      recentInvoices: ((p.recent_invoices || []) as Row[]).map((i) => ({ id: i.id as string, number: i.number as string, amount: naira(i.amount_kobo), status: i.status as string, issuedAt: ms(i.issued_at), paidAt: ms(i.paid_at), businessId: i.operator_id as string, business: (i.business || "") as string })),
    },
  };
}
export type PaymentsOverview = Awaited<ReturnType<typeof loadPaymentsOverview>>;

// ---------------------------------------------------------------- PulseNet plans and billing settings

export async function loadBillingAdmin(db: Db): Promise<{ plans: BillingPlan[]; settings: PlatformBillingSettings }> {
  const [plans, settings] = await Promise.all([
    db.from("subscription_plans").select("*").order("sort_order", { ascending: true }),
    db.from("platform_settings").select("*").eq("id", true).maybeSingle(),
  ]);
  check(plans.error); check(settings.error);
  const s = (settings.data || {}) as Row;
  return {
    plans: ((plans.data || []) as Row[]).map(mapPlan),
    settings: { trialDays: Number(s.trial_days ?? 14), graceDays: Number(s.grace_days ?? 7), trialPlanCode: String(s.trial_plan_code || "growth"), onlineFeePercent: Number(s.online_fee_percent || 0), bankDetails: String(s.bank_details || "") },
  };
}

const int = (v: unknown, min: number, max: number) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
const limit = (v: unknown) => (v === null || v === "" || v === undefined ? null : int(v, 1, 100000));

export async function runBillingAdmin(db: Db, action: string, p: Row) {
  await requirePlatform(db, true);
  switch (action) {
    case "savePlan": {
      const name = String(p.name || "").trim().slice(0, 40);
      const price = Number(p.price), yearly = p.yearlyPrice === "" || p.yearlyPrice == null ? null : Number(p.yearlyPrice);
      if (!name) throw new AdminError("Enter a plan name.");
      if (!(price >= 0)) throw new AdminError("Enter a monthly price of 0 or more.");
      if (yearly !== null && !(yearly >= 0)) throw new AdminError("Enter a yearly price of 0 or more, or leave it empty.");
      const row = {
        name, price_kobo: Math.round(price * 100), yearly_price_kobo: yearly === null ? null : Math.round(yearly * 100),
        routers_limit: limit(p.routers), team_limit: limit(p.team), agents_limit: limit(p.agents), sms_credits: int(p.sms, 0, 100000) ?? 0,
        features: (Array.isArray(p.features) ? p.features : String(p.features || "").split("\n")).map((f: unknown) => String(f).trim()).filter(Boolean).slice(0, 12),
      };
      const res = p.id
        ? await db.from("subscription_plans").update(row).eq("id", p.id).select("*").maybeSingle()
        : await db.from("subscription_plans").insert({ ...row, code: `plan-${Date.now().toString(36)}`, sort_order: 50, active: true }).select("*").maybeSingle();
      check(res.error);
      if (!res.data) throw new AdminError("This plan wasn’t saved.", 403);
      return { plan: mapPlan(res.data) };
    }
    case "togglePlan": {
      const res = await db.from("subscription_plans").update({ active: Boolean(p.active) }).eq("id", p.id).select("id").maybeSingle();
      check(res.error); return {};
    }
    case "saveSettings": {
      const trial = int(p.trialDays, 0, 90), grace = int(p.graceDays, 0, 60), fee = Number(p.onlineFeePercent);
      if (trial === null) throw new AdminError("Trial length must be 0 to 90 days.");
      if (grace === null) throw new AdminError("Grace period must be 0 to 60 days.");
      if (!(fee >= 0 && fee <= 20)) throw new AdminError("The online sales fee must be between 0% and 20%.");
      const res = await db.from("platform_settings").update({ trial_days: trial, grace_days: grace, online_fee_percent: Math.round(fee * 100) / 100, bank_details: String(p.bankDetails || "").slice(0, 500), trial_plan_code: String(p.trialPlanCode || "growth"), updated_at: new Date().toISOString() }).eq("id", true).select("id").maybeSingle();
      check(res.error);
      if (!res.data) throw new AdminError("Settings weren’t saved.", 403);
      return {};
    }
    // One business's subscription
    case "markPaid": { const r = await db.rpc("admin_mark_invoice_paid", { p_invoice: p.invoiceId, p_method: p.method || "transfer", p_reference: p.reference || null }); check(r.error); return {}; }
    case "voidInvoice": { const r = await db.rpc("admin_void_invoice", { p_invoice: p.invoiceId }); check(r.error); return {}; }
    case "extend": { const r = await db.rpc("admin_extend_subscription", { p_operator: p.operatorId, p_days: Number(p.days) }); check(r.error); return {}; }
    case "setPlan": { const r = await db.rpc("admin_set_subscription", { p_operator: p.operatorId, p_plan: p.planId, p_status: p.status }); check(r.error); return {}; }
    default: throw new AdminError("Unknown action.");
  }
}
