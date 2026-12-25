// PulseNet subscriptions: shared shapes and wording (used by the dashboard, settings and admin).

export type BillingPlan = {
  id: string; code: string; name: string; price: number; yearlyPrice: number | null;
  routers: number | null; team: number | null; agents: number | null; sms: number;
  features: string[]; active: boolean; sort: number;
};
export type Effective = "trial" | "active" | "due" | "locked";
export type BillingState = {
  status: "trial" | "active" | "past_due" | "cancelled";
  effective: Effective; locked: boolean;
  endsAt: number | null; graceEndsAt: number | null; cycle: "monthly" | "yearly";
  plan: { id: string; code: string; name: string; price: number; yearlyPrice: number | null; routers: number | null; team: number | null; agents: number | null } | null;
  pendingPlanId: string | null; pendingCycle: "monthly" | "yearly" | null;
};
export type Invoice = { id: string; number: string; amount: number; status: "open" | "paid" | "void"; issuedAt: number | null; paidAt: number | null; planId: string | null; cycle: string | null; method: string | null; reference: string | null };
export type MyBilling = BillingState & {
  usage: { routers: number; team: number; agents: number };
  trialDays: number; graceDays: number; bankDetails: string;
  plans: BillingPlan[]; invoices: Invoice[];
};
export type PlatformBillingSettings = { trialDays: number; graceDays: number; trialPlanCode: string; onlineFeePercent: number; bankDetails: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const ms = (t: unknown) => (t ? new Date(t as string).getTime() : null);
const naira = (k: unknown) => Math.round(Number(k || 0)) / 100;

export const mapPlan = (p: Row): BillingPlan => ({
  id: p.id, code: p.code || "", name: p.name, price: naira(p.price_kobo),
  yearlyPrice: p.yearly_price_kobo == null ? null : naira(p.yearly_price_kobo),
  routers: p.routers_limit ?? null, team: p.team_limit ?? null, agents: p.agents_limit ?? null, sms: Number(p.sms_credits || 0),
  features: p.features || [], active: Boolean(p.active), sort: Number(p.sort_order || 0),
});

export const mapInvoice = (i: Row): Invoice => ({
  id: i.id, number: i.number, amount: naira(i.amount_kobo), status: i.status, issuedAt: ms(i.issued_at), paidAt: ms(i.paid_at),
  planId: i.plan_id || null, cycle: i.cycle || null, method: i.method || null, reference: i.reference || null,
});

/** Maps billing_info / my_billing JSON from the database. */
export function mapBillingState(b: Row): BillingState {
  const p = b.plan as Row | null;
  return {
    status: b.status || "trial", effective: b.effective || "trial", locked: Boolean(b.locked),
    endsAt: ms(b.ends_at), graceEndsAt: ms(b.grace_ends_at), cycle: b.cycle === "yearly" ? "yearly" : "monthly",
    plan: p ? { id: p.id, code: p.code || "", name: p.name, price: naira(p.price_kobo), yearlyPrice: p.yearly_price_kobo == null ? null : naira(p.yearly_price_kobo), routers: p.routers_limit ?? null, team: p.team_limit ?? null, agents: p.agents_limit ?? null } : null,
    pendingPlanId: b.pending_plan_id || null, pendingCycle: b.pending_cycle || null,
  };
}

/** Same rule as the database's billing_info(), for the admin's lists. */
export function effectiveOf(status: string, endsAt: number | null, graceDays: number, now = Date.now()): Effective {
  if (status === "cancelled") return "locked";
  if (status === "trial") return !endsAt || endsAt > now ? "trial" : "locked";
  if (!endsAt || endsAt > now) return status === "past_due" ? "due" : "active";
  return endsAt + graceDays * 86400000 > now ? "due" : "locked";
}

export const daysLeft = (t: number | null, now = Date.now()) => (t ? Math.max(0, Math.ceil((t - now) / 86400000)) : 0);

/** One-line summary for banners and the billing page. */
export function billingHeadline(b: Pick<BillingState, "effective" | "status" | "endsAt" | "graceEndsAt" | "plan">, now = Date.now()) {
  const d = daysLeft(b.endsAt, now);
  const plan = b.plan?.name || "PulseNet";
  switch (b.effective) {
    case "trial": return `Free trial of ${plan}: ${d} ${d === 1 ? "day" : "days"} left`;
    case "active": return `${plan} plan, paid until ${b.endsAt ? new Date(b.endsAt).toLocaleDateString("en-NG", { dateStyle: "medium" }) : "—"}`;
    case "due": { const g = daysLeft(b.graceEndsAt, now); return `Payment for ${plan} is due. Pay within ${g} ${g === 1 ? "day" : "days"} to avoid changes being paused`; }
    default: return b.status === "trial" ? "Your free trial has ended. Choose a plan to keep making changes" : "Your subscription is not active. Renew to keep making changes";
  }
}

export const EFFECTIVE_LABEL: Record<Effective, string> = { trial: "Free trial", active: "Active", due: "Payment due", locked: "Paused" };

/** Shown in the live demo and local testing, where there is no database. */
export function sampleBilling(now = Date.now()): MyBilling {
  const plans: BillingPlan[] = [
    { id: "sp-starter", code: "starter", name: "Starter", price: 10000, yearlyPrice: 100000, routers: 2, team: 2, agents: 3, sms: 0, features: ["Vouchers and plans", "Customer login page", "Basic reports"], active: true, sort: 1 },
    { id: "sp-growth", code: "growth", name: "Growth", price: 25000, yearlyPrice: 250000, routers: 10, team: 5, agents: 15, sms: 50, features: ["Everything in Starter", "Online payments on the login page", "Exports", "Custom branding", "Email alerts"], active: true, sort: 2 },
    { id: "sp-pro", code: "pro", name: "Pro", price: 50000, yearlyPrice: 500000, routers: 30, team: 15, agents: null, sms: 200, features: ["Everything in Growth", "SMS alerts", "Priority support", "Advanced reports"], active: true, sort: 3 },
  ];
  const g = plans[1];
  return {
    status: "trial", effective: "trial", locked: false, endsAt: now + 9 * 86400000, graceEndsAt: null, cycle: "monthly",
    plan: { id: g.id, code: g.code, name: g.name, price: g.price, yearlyPrice: g.yearlyPrice, routers: g.routers, team: g.team, agents: g.agents },
    pendingPlanId: null, pendingCycle: null,
    usage: { routers: 3, team: 2, agents: 2 }, trialDays: 14, graceDays: 7,
    bankDetails: "PlugNet Enterprise · Example Bank · 0123456789",
    plans, invoices: [],
  };
}
