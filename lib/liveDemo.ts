// ─────────────────────────────────────────────────────────────────────────────
// PulseNet LIVE DEMO — the public "Try live demo" buttons.
//
// /demo sets the "pn-live-demo" cookie for 24 hours. While it is set:
//   • the server answers sign-in checks with a sample hotspot business ("CityLink WiFi"),
//     without contacting Supabase (lib/supabase-server.ts, middleware.ts);
//   • the dashboard keeps its data under its own browser key (pulsenet.demo.v1), so a real
//     account's saved data on the same computer is never touched;
//   • /api/* and /admin are closed to the visitor.
// Changes stay in the visitor's browser and the sample data resets after 24 hours.
// ─────────────────────────────────────────────────────────────────────────────

export const LIVE_DEMO_COOKIE = "pn-live-demo";
export const LIVE_DEMO_HOURS = 24;
export const DEMO_STORE_KEY = "pulsenet.demo.v1";
export const DEMO_ROUTER_ID = "rt-1"; // the sample hotspot whose login page the "Wi-Fi customer" view opens

export function isLiveDemoBrowser() {
  if (typeof document === "undefined") return false;
  return /(?:^|; )pn-live-demo=1(?:;|$)/.test(document.cookie);
}

/** Start or resume the demo in this browser. `fresh` throws away earlier demo changes. */
export function startLiveDemo(fresh = false) {
  if (typeof window === "undefined") return;
  let startedAt = 0;
  try { startedAt = Number(JSON.parse(localStorage.getItem(DEMO_STORE_KEY) || "{}").demoStartedAt || 0); } catch {}
  if (fresh || !startedAt || Date.now() - startedAt > LIVE_DEMO_HOURS * 3600000) {
    try { localStorage.removeItem(DEMO_STORE_KEY); } catch {}
  }
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${LIVE_DEMO_COOKIE}=1; path=/; max-age=${LIVE_DEMO_HOURS * 3600}; samesite=lax${secure}`;
}

/** End the demo in this browser and forget its sample data. */
export function endLiveDemo() {
  if (typeof window === "undefined") return;
  document.cookie = `${LIVE_DEMO_COOKIE}=; path=/; max-age=0; samesite=lax`;
  try { localStorage.removeItem(DEMO_STORE_KEY); } catch {}
}

export function exitLiveDemo(next = "/") {
  endLiveDemo();
  window.location.assign(next);
}
