import { ACTIVITY_GROUPS } from "./activityLabels";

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
    db.from("subscriptions").select("plan_id,status,renews_at,updated_at").eq("operator_id", id).maybeSingle(),
    db.from("invoices").select("id,number,amount_kobo,status,issued_at,paid_at").eq("operator_id", id).order("issued_at", { ascending: false }).limit(10),
    db.from("audit_logs").select("id,user_id,action,details,created_at").eq("operator_id", id).order("created_at", { ascending: false }).limit(15),
  ]);
  [summary, people, invites, routers, plans, payments, sub, invoices, activity].forEach((r) => check(r.error));

  let planName = "";
  if (sub.data?.plan_id) {
    const p = await db.from("subscription_plans").select("name,price_kobo").eq("id", sub.data.plan_id).maybeSingle();
    planName = p.data ? `${p.data.name} (₦${naira(p.data.price_kobo).toLocaleString("en-NG")}/month)` : "";
  }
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
    subscription: sub.data ? { plan: planName, status: sub.data.status, renewsAt: ms(sub.data.renews_at) } : null,
    invoices: ((invoices.data || []) as Row[]).map((i) => ({ id: i.id, number: i.number, amount: naira(i.amount_kobo), status: i.status, issuedAt: ms(i.issued_at), paidAt: ms(i.paid_at) })),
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
