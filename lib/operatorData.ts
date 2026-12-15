// Server-side: read and change a hotspot business's data in Supabase.
// Every query runs as the signed-in person, so the database's row-level security decides
// what they may see or change (owner, staff or agent of their own business only).
import { mapBillingState, mapInvoice, mapPlan, type BillingState, type MyBilling } from "./billing";
import type { Agent, Batch, Customer, Member, Payment, Plan, Profile, Router, Session, Settings, Voucher } from "./storeTypes";
import { DEFAULT_SETTINGS, unitOf } from "./storeTypes";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

const ms = (value: string | null | undefined) => (value ? new Date(value).getTime() : null);
const naira = (kobo: number | string | null | undefined) => Math.round(Number(kobo || 0)) / 100;
const kobo = (value: number) => Math.round(Number(value || 0) * 100);

function bytes(n: number) {
  if (!n) return "0 MB";
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(n / 1e6))} MB`;
}
function duration(start: string, stop: string | null) {
  const mins = Math.max(0, Math.round(((stop ? new Date(stop).getTime() : Date.now()) - new Date(start).getTime()) / 60000));
  const h = Math.floor(mins / 60);
  return h ? `${h}h ${String(mins % 60).padStart(2, "0")}m` : `${mins}m`;
}

export const toRouter = (r: Row, secret = ""): Router => ({
  id: r.id, name: r.name, site: r.site || "", brand: r.brand || "MikroTik", secret,
  status: r.status === "online" ? "online" : "offline", users: Number(r.users_online || 0),
  lastSeen: ms(r.last_seen_at), createdAt: ms(r.created_at) || Date.now(),
});
export const toPlan = (p: Row): Plan => ({
  id: p.id, name: p.name, price: naira(p.price_kobo), duration: Number(p.duration_value), unit: unitOf(p.duration_unit),
  speed: Number(p.speed_mbps), dataGb: p.data_cap_gb == null ? null : Number(p.data_cap_gb), devices: Number(p.devices || 1),
  active: Boolean(p.active), createdAt: ms(p.created_at) || Date.now(),
});
const toVoucher = (v: Row): Voucher => ({ code: v.code, planId: v.plan_id, batchId: v.batch_id, status: v.status, createdAt: ms(v.created_at) || Date.now(), expiresAt: ms(v.expires_at) });
const toBatch = (b: Row): Batch => ({ id: b.id, name: b.name, planId: b.plan_id, qty: Number(b.quantity), createdAt: ms(b.created_at) || Date.now() });
const planRow = (p: Omit<Plan, "id" | "createdAt" | "active">) => ({
  name: String(p.name || "").trim(), price_kobo: kobo(p.price), duration_value: Math.max(1, Math.round(Number(p.duration))),
  duration_unit: unitOf(p.unit), speed_mbps: Math.max(1, Math.round(Number(p.speed))),
  data_cap_gb: p.dataGb ? Number(p.dataGb) : null, devices: Math.max(1, Math.round(Number(p.devices || 1))),
});

function toSettings(row: Row, recipients: Row[], exports: Row[]): Settings {
  const b = row?.branding || {};
  return {
    branding: { ...DEFAULT_SETTINGS.branding, ...b, logo: b.logoPath ?? null, favicon: b.faviconPath ?? null },
    notifications: { events: { ...DEFAULT_SETTINGS.notifications.events, ...(row?.notifications || {}) }, recipients: recipients.map((r) => ({ id: r.id, type: r.type, value: r.value })) },
    gateway: { ...DEFAULT_SETTINGS.gateway, ...(row?.gateway || {}) },
    routerDefaults: { ...DEFAULT_SETTINGS.routerDefaults, ...(row?.router_defaults || {}) },
    voucherFormat: { ...DEFAULT_SETTINGS.voucherFormat, ...(row?.voucher_format || {}) },
    exports: exports.map((e) => ({ id: e.id, at: ms(e.created_at) || Date.now(), data: e.dataset, format: e.format, from: e.date_from || "", to: e.date_to || "", rows: Number(e.row_count || 0) })),
  };
}

async function me(db: Db) {
  const { data: { user } } = await db.auth.getUser();
  if (!user) throw Object.assign(new Error("Please sign in again."), { status: 401 });
  const { data: profile } = await db.from("profiles").select("id,role,status,operator_id,full_name").eq("id", user.id).maybeSingle();
  if (!profile?.operator_id || profile.status !== "active" || !["owner", "staff", "agent"].includes(profile.role)) {
    throw Object.assign(new Error("This account is not linked to a hotspot business."), { status: 403 });
  }
  return { userId: user.id as string, operatorId: profile.operator_id as string, role: profile.role as "owner" | "staff" | "agent" };
}

const rows = async (query: Promise<{ data: Row[] | null; error: unknown }>) => {
  const { data, error } = await query;
  return error ? [] : data || [];
};

/** Everything the dashboard shows, in the same shape the screens already use. */
export async function loadOperatorData(db: Db) {
  const who = await me(db);
  const op = who.operatorId;
  const [operator, routers, plans, batches, vouchers, agents, agentBatches, profiles, invites, settingsRow, recipients, exports, sessions, customers, devices, payments] = await Promise.all([
    db.from("operators").select("*").eq("id", op).maybeSingle().then((r: Row) => r.data),
    rows(db.from("routers").select("*").eq("operator_id", op).order("created_at", { ascending: false })),
    rows(db.from("plans").select("*").eq("operator_id", op).order("created_at", { ascending: false })),
    rows(db.from("voucher_batches").select("*").eq("operator_id", op).order("created_at", { ascending: false })),
    rows(db.from("vouchers").select("code,plan_id,batch_id,status,created_at,expires_at").eq("operator_id", op).order("created_at", { ascending: false }).limit(5000)),
    rows(db.from("agents").select("*").eq("operator_id", op).order("created_at", { ascending: false })),
    rows(db.from("agent_batches").select("agent_id,batch_id")),
    rows(db.from("profiles").select("id,full_name,email,role,status,created_at").eq("operator_id", op)),
    who.role === "owner" ? rows(db.from("invites").select("id,email,role,created_at").eq("operator_id", op).is("accepted_at", null)) : Promise.resolve([]),
    db.from("operator_settings").select("*").eq("operator_id", op).maybeSingle().then((r: Row) => r.data),
    who.role === "owner" ? rows(db.from("notification_recipients").select("*").eq("operator_id", op)) : Promise.resolve([]),
    rows(db.from("export_jobs").select("*").eq("operator_id", op).order("created_at", { ascending: false }).limit(50)),
    rows(db.from("sessions").select("*").eq("operator_id", op).order("started_at", { ascending: false }).limit(300)),
    rows(db.from("customers").select("*").eq("operator_id", op).order("last_seen_at", { ascending: false, nullsFirst: false }).limit(1000)),
    rows(db.from("devices").select("customer_id,mac_address,last_seen_at").eq("operator_id", op)),
    rows(db.from("payments").select("*").eq("operator_id", op).order("created_at", { ascending: false }).limit(1000)),
  ]);

  // Router secrets are needed for the setup script (owner and staff only).
  const secrets: Record<string, string> = {};
  if (who.role !== "agent") {
    await Promise.all(routers.map(async (r: Row) => {
      const { data } = await db.rpc("get_router_secret", { p_router: r.id });
      secrets[r.id] = typeof data === "string" ? data : "";
    }));
  }

  const routerName = Object.fromEntries(routers.map((r: Row) => [r.id, r.name]));
  const planName = Object.fromEntries(plans.map((p: Row) => [p.id, p.name]));
  const voucherIds = Array.from(new Set(sessions.map((s: Row) => s.voucher_id).filter(Boolean)));
  const paymentVoucherIds = Array.from(new Set(payments.map((p: Row) => p.voucher_id).filter(Boolean)));
  const lookupIds = Array.from(new Set([...voucherIds, ...paymentVoucherIds]));
  const voucherInfo = lookupIds.length ? await rows(db.from("vouchers").select("id,code,plan_id").in("id", lookupIds)) : [];
  const vById = Object.fromEntries(voucherInfo.map((v: Row) => [v.id, v]));
  const customerName = Object.fromEntries(customers.map((c: Row) => [c.id, c.name || c.phone || c.email || "Customer"]));
  const deviceOf: Record<string, string> = {};
  for (const d of devices) if (d.customer_id && !deviceOf[d.customer_id]) deviceOf[d.customer_id] = d.mac_address;
  const lastVoucherOf: Record<string, string> = {};
  for (const s of sessions) if (s.customer_id && s.voucher_id && !lastVoucherOf[s.customer_id]) lastVoucherOf[s.customer_id] = vById[s.voucher_id]?.code || "";

  const team: Member[] = [
    ...profiles.filter((p: Row) => ["owner", "staff", "agent"].includes(p.role)).map((p: Row) => ({
      id: `p:${p.id}`, name: p.full_name || p.email, email: p.email, role: p.role, status: p.status === "active" ? "active" : "invited", createdAt: ms(p.created_at) || Date.now(),
    }) as Member),
    ...invites.map((i: Row) => ({ id: `i:${i.id}`, name: i.email, email: i.email, role: i.role, status: "invited", createdAt: ms(i.created_at) || Date.now() }) as Member),
  ];

  const profile: Profile = {
    name: operator?.business_name || "", email: operator?.email || "", phone: operator?.phone || "",
    country: operator?.country || "Nigeria", currency: operator?.currency || "NGN", timezone: operator?.timezone || "Africa/Lagos", address: operator?.address || "",
  };

  // Agents don't see PulseNet billing; owners and staff get a summary for the dashboard banner.
  let billing: BillingState | null = null;
  if (who.role !== "agent") {
    const b = await db.rpc("my_billing");
    if (!b.error && b.data) billing = mapBillingState(b.data);
  }

  return {
    role: who.role,
    billing,
    data: {
      routers: routers.map((r: Row) => toRouter(r, secrets[r.id])),
      plans: plans.map(toPlan),
      batches: batches.map(toBatch),
      vouchers: vouchers.map(toVoucher),
      agents: agents.map((a: Row) => ({
        id: a.id, name: a.name, phone: a.phone, email: a.email, area: a.area, rate: Number(a.commission_percent || 0),
        batchId: agentBatches.find((x: Row) => x.agent_id === a.id)?.batch_id || null, active: Boolean(a.active), createdAt: ms(a.created_at) || Date.now(),
      }) as Agent),
      team,
      profile,
      settings: toSettings(settingsRow, recipients, exports),
    },
    sessions: sessions.filter((s: Row) => !s.stopped_at).map((s: Row): Session => ({
      id: s.id, voucher: vById[s.voucher_id]?.code || "—", device: s.mac_address || "Unknown device", ip: s.ip || "—",
      router: routerName[s.router_id] || "—", plan: planName[vById[s.voucher_id]?.plan_id] || "—",
      duration: duration(s.started_at, s.stopped_at), down: bytes(Number(s.bytes_down)), up: bytes(Number(s.bytes_up)),
    })),
    customers: customers.map((c: Row): Customer => ({
      id: c.id, name: c.name || "", phone: c.phone || "", device: deviceOf[c.id] || "", lastVoucher: lastVoucherOf[c.id] || "",
      spent: naira(c.total_spent_kobo), dataMb: Number(c.data_mb || 0), firstSeen: ms(c.first_seen_at) || Date.now(), lastSeen: ms(c.last_seen_at),
      status: c.status === "online" || c.status === "blocked" ? c.status : "offline",
    })),
    payments: payments.map((p: Row): Payment => ({
      id: p.id, reference: p.reference, customer: customerName[p.customer_id] || "Walk-in customer", plan: planName[p.plan_id] || planName[vById[p.voucher_id]?.plan_id] || "—",
      amount: naira(p.amount_kobo), method: p.method === "card" ? "Card" : "Transfer", status: p.status, createdAt: ms(p.paid_at || p.created_at) || Date.now(),
    })),
  };
}

function fail(error: { message?: string; code?: string } | null, friendly?: string) {
  if (!error) return;
  const raw = error.message || "";
  const msg = friendly
    || (/^not allowed$|permission denied|row-level security/i.test(raw) ? "Your role can’t make this change. Ask the business owner." : "")
    || raw || "Something went wrong.";
  throw Object.assign(new Error(msg), { status: 400 });
}

// Row-level security turns a change you may not make into "0 rows changed" instead of an error.
// This makes that visible to the person.
async function changed(query: Promise<{ data: Row[] | null; error: { message?: string; code?: string } | null }>, friendly?: string) {
  const { data, error } = await query;
  fail(error, error ? friendly : undefined);
  if (!data || data.length === 0) throw Object.assign(new Error("This wasn’t changed. It may have been removed, or your role can’t change it. Ask the business owner."), { status: 403 });
  return data;
}

/** One change from the dashboard. Returns whatever the screen needs back (new ids, codes, secrets). */
export async function runOperatorAction(db: Db, action: string, p: Row) {
  const who = await me(db);
  const op = who.operatorId;
  switch (action) {
    case "addRouter": {
      const { data, error } = await db.rpc("create_router", { p_name: p.name, p_site: p.site || "", p_brand: p.brand || "MikroTik" });
      fail(error);
      const created = Array.isArray(data) ? data[0] : data;
      const { data: row } = await db.from("routers").select("*").eq("id", created.o_id).single();
      return { router: toRouter(row, created.o_secret) };
    }
    case "removeRouter": {
      await changed(db.from("routers").delete().eq("id", p.id).eq("operator_id", op).select("id")); return {};
    }
    case "addPlan":
    case "duplicatePlan": {
      let source = p.plan;
      if (action === "duplicatePlan") {
        const { data } = await db.from("plans").select("*").eq("id", p.id).eq("operator_id", op).single();
        if (!data) fail({ message: "Plan not found." });
        source = { ...toPlan(data), name: `${data.name} copy` };
      }
      const { data, error } = await db.from("plans").insert({ ...planRow(source), operator_id: op }).select("*").single();
      fail(error); return { plan: toPlan(data) };
    }
    case "updatePlan": {
      const { data, error } = await db.from("plans").update(planRow(p.plan)).eq("id", p.id).eq("operator_id", op).select("*").single();
      fail(error); return { plan: toPlan(data) };
    }
    case "togglePlan": {
      await changed(db.from("plans").update({ active: Boolean(p.active) }).eq("id", p.id).eq("operator_id", op).select("id")); return {};
    }
    case "removePlan": {
      const { data, error } = await db.from("plans").delete().eq("id", p.id).eq("operator_id", op).select("id");
      fail(error, error && /foreign key|violates/i.test(error.message) ? "This plan has vouchers, so it can’t be deleted. Switch it off instead." : undefined);
      if (!data?.length) fail({ message: "This plan wasn’t deleted. Your role may not allow it." });
      return {};
    }
    case "generate": {
      const { data: batchId, error } = await db.rpc("generate_voucher_batch", { p_plan: p.planId, p_quantity: Number(p.qty), p_prefix: p.prefix || "", p_name: p.name || "" });
      fail(error);
      const [{ data: batch }, vouchers] = await Promise.all([
        db.from("voucher_batches").select("*").eq("id", batchId).single(),
        rows(db.from("vouchers").select("code,plan_id,batch_id,status,created_at,expires_at").eq("batch_id", batchId)),
      ]);
      return { batch: toBatch(batch), vouchers: vouchers.map(toVoucher) };
    }
    case "setVoucherStatus": {
      await changed(db.from("vouchers").update({ status: p.status }).eq("code", p.code).eq("operator_id", op).select("code")); return {};
    }
    case "addAgent": {
      const a = p.agent || {};
      const { data, error } = await db.from("agents").insert({ operator_id: op, name: a.name, phone: a.phone || "", email: a.email || "", area: a.area || "", commission_percent: Number(a.rate || 0) }).select("*").single();
      fail(error);
      if (a.batchId) fail((await db.from("agent_batches").insert({ agent_id: data.id, batch_id: a.batchId })).error);
      return { agent: { id: data.id, name: data.name, phone: data.phone, email: data.email, area: data.area, rate: Number(data.commission_percent), batchId: a.batchId || null, active: data.active, createdAt: ms(data.created_at) } };
    }
    case "removeAgent": {
      await changed(db.from("agents").delete().eq("id", p.id).eq("operator_id", op).select("id")); return {};
    }
    case "toggleAgent": {
      await changed(db.from("agents").update({ active: Boolean(p.active) }).eq("id", p.id).eq("operator_id", op).select("id")); return {};
    }
    case "inviteMember": {
      const email = String(p.email || "").trim().toLowerCase();
      const { data, error } = await db.from("invites").insert({ operator_id: op, email, role: p.role === "agent" ? "agent" : "staff", invited_by: who.userId }).select("id,email,role,created_at").single();
      fail(error, error && /duplicate|unique/i.test(error.message) ? "There is already an open invitation for this email." : undefined);
      return { member: { id: `i:${data.id}`, name: p.name || email, email, role: data.role, status: "invited", createdAt: ms(data.created_at) } };
    }
    case "removeMember": {
      const id = String(p.id || "");
      if (!id.startsWith("i:")) fail({ message: "Active team members can’t be removed from here yet. Ask PulseNet support to remove them." });
      await changed(db.from("invites").delete().eq("id", id.slice(2)).eq("operator_id", op).select("id")); return {};
    }
    case "saveProfile": {
      const x = p.profile || {};
      await changed(db.from("operators").update({ business_name: x.name || "", email: x.email || "", phone: x.phone || "", country: x.country || "Nigeria", currency: x.currency || "NGN", timezone: x.timezone || "Africa/Lagos", address: x.address || "" }).eq("id", op).select("id"));
      return {};
    }
    case "updateSettings": {
      const v = p.value;
      if (p.key === "exports") {
        const latest = Array.isArray(v) ? v[0] : null;
        if (latest) fail((await db.from("export_jobs").insert({ operator_id: op, dataset: latest.data, format: latest.format, date_from: latest.from || null, date_to: latest.to || null, row_count: latest.rows || 0, created_by: who.userId })).error);
        return {};
      }
      if (p.key === "notifications") {
        await changed(db.from("operator_settings").update({ notifications: v.events }).eq("operator_id", op).select("operator_id"));
        const { error: delError } = await db.from("notification_recipients").delete().eq("operator_id", op);
        fail(delError);
        const list = (v.recipients || []).filter((r: Row) => r.value).map((r: Row) => ({ operator_id: op, type: r.type, value: r.value }));
        if (list.length) fail((await db.from("notification_recipients").insert(list)).error);
        return {};
      }
      const column = ({ branding: "branding", gateway: "gateway", routerDefaults: "router_defaults", voucherFormat: "voucher_format" } as Record<string, string>)[p.key];
      if (!column) fail({ message: "Unknown setting." });
      let value = v;
      if (p.key === "branding") { const { logo, favicon, ...rest } = v; value = { ...rest, logoPath: logo ?? null, faviconPath: favicon ?? null }; }
      if (p.key === "gateway") { const { ...rest } = v; delete rest.secretKey; value = rest; }
      await changed(db.from("operator_settings").update({ [column]: value }).eq("operator_id", op).select("operator_id"));
      return {};
    }
    default:
      throw Object.assign(new Error("Unknown action."), { status: 400 });
  }
}


/** The business's Billing page: where it stands, usage, PulseNet's plans and its invoices. */
export async function loadMyBilling(db: Db): Promise<MyBilling> {
  const who = await me(db);
  if (who.role === "agent") throw Object.assign(new Error("Only the business owner and staff can see billing."), { status: 403 });
  const [b, plans, invoices] = await Promise.all([
    db.rpc("my_billing"),
    db.from("subscription_plans").select("*").eq("active", true).order("sort_order", { ascending: true }),
    who.role === "owner" ? db.from("invoices").select("*").eq("operator_id", who.operatorId).order("issued_at", { ascending: false }).limit(24) : Promise.resolve({ data: [], error: null }),
  ]);
  fail(b.error); fail(plans.error); fail(invoices.error);
  const d = b.data as Row;
  return {
    ...mapBillingState(d),
    usage: { routers: Number(d.usage?.routers || 0), team: Number(d.usage?.team || 0), agents: Number(d.usage?.agents || 0) },
    trialDays: Number(d.trial_days || 14), graceDays: Number(d.grace_days || 7), bankDetails: String(d.bank_details || ""),
    plans: ((plans.data || []) as Row[]).map(mapPlan),
    invoices: ((invoices.data || []) as Row[]).map(mapInvoice),
  };
}

/** Owner picks a plan: an invoice is created for them to pay. */
export async function choosePlan(db: Db, planId: string, cycle: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(planId))) throw Object.assign(new Error("Choose a plan."), { status: 400 });
  const { data, error } = await db.rpc("choose_plan", { p_plan: planId, p_cycle: cycle === "yearly" ? "yearly" : "monthly" });
  fail(error, error && /Only the business owner/.test(error.message || "") ? "Only the business owner can choose a plan." : undefined);
  return { invoiceId: data as string };
}
