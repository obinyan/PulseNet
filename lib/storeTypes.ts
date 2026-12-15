// Shared shapes and defaults for the hotspot dashboard (used by the browser store and the server).
export type Router = { id: string; name: string; site: string; brand: string; secret: string; status: "online" | "offline"; users: number; lastSeen: number | null; createdAt: number };
export type PlanUnit = "minutes" | "hours" | "days";
export const unitOf = (u: unknown): PlanUnit => (u === "minutes" || u === "hours" ? u : "days");
export type Plan = { id: string; name: string; price: number; duration: number; unit: PlanUnit; speed: number; dataGb: number | null; devices: number; active: boolean; createdAt: number };
export type VStatus = "unused" | "active" | "used" | "expired" | "disabled";
export type Voucher = { code: string; planId: string; batchId: string; status: VStatus; createdAt: number; expiresAt?: number | null };
export type Batch = { id: string; name: string; planId: string; qty: number; createdAt: number };
export type Session = { id: string; voucher: string; device: string; ip: string; router: string; plan: string; duration: string; down: string; up: string };
export type Customer = { id: string; name: string; phone: string; device: string; lastVoucher: string; spent: number; dataMb: number; firstSeen: number; lastSeen: number | null; status: "online" | "offline" | "blocked" };
export type Payment = { id: string; reference: string; customer: string; plan: string; amount: number; method: "Card" | "Transfer"; status: "successful" | "pending" | "failed"; createdAt: number };
export type Agent = { id: string; name: string; phone: string; email: string; area: string; rate: number; batchId: string | null; active: boolean; createdAt: number };
export type Member = { id: string; name: string; email: string; role: "owner" | "staff" | "agent"; status: "active" | "invited"; createdAt: number };
export type Profile = { name: string; email: string; phone: string; country: string; currency: string; timezone: string; address: string };
export const NOTIFY_EVENTS = [["router_offline", "Router goes offline"], ["router_online", "Router back online"], ["low_stock", "Low voucher stock"], ["payment_ok", "Payment received"], ["payment_fail", "Payment failed"], ["commission", "Agent commission due"], ["daily", "Daily summary"]] as const;
export type Settings = {
  branding: { logo: string | null; favicon: string | null; businessName: string; primary: string; accent: string; title: string; message: string; button: string; support: string };
  notifications: { events: Record<string, { email: boolean; sms: boolean; app: boolean }>; recipients: { id: string; type: "email" | "sms"; value: string }[] };
  gateway: { provider: "paystack" | "flutterwave"; live: boolean; publicKey: string; card: boolean; transfer: boolean; ussd: boolean; customerPaysFee: boolean; bank: string; accountNumber: string; accountName: string };
  routerDefaults: { accountingMinutes: number; idleMinutes: number; devices: number; dns1: string; dns2: string; rememberDevices: boolean; freeSites: string[] };
  voucherFormat: { length: number; group: number; prefix: string; separator: "dash" | "none"; charset: "safe" | "numbers" | "letters"; caseMode: "upper" | "lower"; expiryDays: number | null; startFrom: "first-login" | "generation" };
  exports: { id: string; at: number; data: string; format: "CSV" | "JSON"; from: string; to: string; rows: number }[];
};
export const DEFAULT_SETTINGS: Settings = {
  branding: { logo: null, favicon: null, businessName: "", primary: "#3b50c8", accent: "#8ea0ff", title: "", message: "", button: "Connect", support: "" },
  notifications: { events: Object.fromEntries(NOTIFY_EVENTS.map(([k]) => [k, { email: ["router_offline", "low_stock", "payment_ok", "payment_fail", "commission", "daily"].includes(k), sms: ["router_offline", "payment_fail"].includes(k), app: !["commission", "daily"].includes(k) }])), recipients: [] },
  gateway: { provider: "paystack", live: false, publicKey: "", card: true, transfer: true, ussd: false, customerPaysFee: false, bank: "", accountNumber: "", accountName: "" },
  routerDefaults: { accountingMinutes: 5, idleMinutes: 10, devices: 1, dns1: "8.8.8.8", dns2: "1.1.1.1", rememberDevices: false, freeSites: [] },
  voucherFormat: { length: 8, group: 4, prefix: "", separator: "dash", charset: "safe", caseMode: "upper", expiryDays: null, startFrom: "first-login" },
  exports: [],
};
export type PlanInput = Omit<Plan, "id" | "createdAt" | "active">;
