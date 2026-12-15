// Plain-language sentences for activity log entries. Shared by the admin and the business dashboard.

export type ActivityEntry = { id: number | string; action: string; details: Record<string, unknown> | null; by: string; at: number | null; business?: string; businessId?: string | null };

export const ACTIVITY_GROUPS: { id: string; label: string; actions: string[] }[] = [
  { id: "routers", label: "Routers", actions: ["router.create", "router.update", "router.delete"] },
  { id: "plans", label: "Plans", actions: ["plan.create", "plan.update", "plan.delete"] },
  { id: "vouchers", label: "Vouchers", actions: ["vouchers.generate", "voucher.disable", "voucher.enable", "voucher.update"] },
  { id: "team", label: "Team and agents", actions: ["member.invite", "invite.cancel", "member.update", "agent.create", "agent.update", "agent.delete"] },
  { id: "settings", label: "Business and settings", actions: ["business.update", "settings.update", "gateway.update"] },
  { id: "billing", label: "Billing", actions: ["billing.choose_plan", "billing.invoice_paid", "billing.invoice_void", "billing.extended", "billing.trial_extended", "billing.plan_set"] },
  { id: "admin", label: "PulseNet staff", actions: ["business.suspend", "business.activate", "support.password_reset"] },
];

const FIELD: Record<string, string> = {
  name: "name", price_kobo: "price", duration_value: "length", duration_unit: "length unit", speed_mbps: "speed", data_cap_gb: "data cap",
  devices: "devices", active: "on/off", site: "site", brand: "brand", phone: "phone", email: "email", area: "area",
  commission_percent: "commission", status: "status", role: "role", business_name: "business name", country: "country",
  currency: "currency", timezone: "time zone", address: "address", branding: "branding", notifications: "notifications",
  gateway: "payment gateway", router_defaults: "router defaults", voucher_format: "voucher format",
  provider: "provider", public_key: "public key", secret_key_encrypted: "secret key", live: "live mode",
};

function show(field: string, v: unknown) {
  if (v === null || v === undefined || v === "") return "none";
  if (field === "price_kobo") return `₦${(Number(v) / 100).toLocaleString("en-NG")}`;
  if (field === "active" || field === "live") return v ? "on" : "off";
  if (field === "speed_mbps") return `${v} Mbps`;
  if (field === "data_cap_gb") return `${v} GB`;
  if (field === "commission_percent") return `${v}%`;
  return String(v);
}

/** "price ₦300 → ₦350, speed 5 Mbps → 8 Mbps" */
export function describeChanges(changes: unknown) {
  if (!changes || typeof changes !== "object") return "";
  return Object.entries(changes as Record<string, unknown>).map(([k, v]) => {
    const label = FIELD[k] || k.replace(/_/g, " ");
    return Array.isArray(v) && v.length === 2 ? `${label} ${show(k, v[0])} → ${show(k, v[1])}` : label;
  }).join(", ");
}

export function describeActivity(a: Pick<ActivityEntry, "action" | "details">) {
  const d = (a.details || {}) as Record<string, unknown>;
  const name = d.name ? ` ${d.name}` : "";
  const ch = describeChanges(d.changes);
  const c = (d.changes || {}) as Record<string, unknown>;
  const onlyActive = Object.keys(c).length === 1 && Array.isArray(c.active);
  if (onlyActive && (a.action === "plan.update" || a.action === "agent.update")) {
    return `Switched ${a.action === "plan.update" ? "plan" : "agent"}${name} ${(c.active as unknown[])[1] ? "on" : "off"}`;
  }
  switch (a.action) {
    case "router.create": return `Added router${name}`;
    case "router.update": return `Changed router${name}${ch ? `: ${ch}` : ""}`;
    case "router.delete": return `Removed router${name}`;
    case "plan.create": return `Created plan${name}`;
    case "plan.update": return `Changed plan${name}${ch ? `: ${ch}` : ""}`;
    case "plan.delete": return `Deleted plan${name}`;
    case "vouchers.generate": return `Generated ${d.quantity ?? ""} vouchers`.replace("  ", " ");
    case "voucher.disable": return `Disabled voucher${name}`;
    case "voucher.enable": return `Re-enabled voucher${name}`;
    case "voucher.update": return `Changed voucher${name}${ch ? `: ${ch}` : ""}`;
    case "member.invite": return `Invited${name}${d.role ? ` as ${d.role}` : ""}`;
    case "invite.cancel": return `Cancelled the invite for${name}`;
    case "member.update": return `Changed team member${name}${ch ? `: ${ch}` : ""}`;
    case "agent.create": return `Added agent${name}`;
    case "agent.update": return `Changed agent${name}${ch ? `: ${ch}` : ""}`;
    case "agent.delete": return `Removed agent${name}`;
    case "business.update": return `Updated the business profile${ch ? `: ${ch}` : ""}`;
    case "settings.update": return `Changed settings${ch ? `: ${ch}` : ""}`;
    case "gateway.update": return "Changed payment gateway keys";
    case "business.suspend": return "PulseNet suspended the business";
    case "business.activate": return "PulseNet reactivated the business";
    case "billing.choose_plan": return `Chose the${name} plan${d.cycle === "yearly" ? ", yearly" : ""}; invoice created`;
    case "billing.invoice_paid": return `PulseNet confirmed payment of invoice${name}`;
    case "billing.invoice_void": return `PulseNet cancelled invoice${name}`;
    case "billing.extended": return `PulseNet extended the subscription by ${d.days ?? ""} days`;
    case "billing.trial_extended": return `PulseNet extended the free trial by ${d.days ?? ""} days`;
    case "billing.plan_set": return `PulseNet set the plan to${name}${d.status ? ` (${String(d.status).replace("_", " ")})` : ""}`;
    case "support.password_reset": return `PulseNet support sent a password reset to${d.email ? ` ${d.email}` : " a team member"}`;
    default: return a.action.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  }
}
