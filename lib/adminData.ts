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
