import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { DEMO_MODE, DEMO_ROLE_COOKIE, createDemoServerClient } from "./demo";
import { LIVE_DEMO_COOKIE } from "./liveDemo";

const url = () => process.env.SUPABASE_URL;
const key = () => process.env.SUPABASE_PUBLISHABLE_KEY;

type RealClient = ReturnType<typeof realClient>;
function realClient(projectUrl: string, publishableKey: string, cookieStore: ReturnType<typeof cookies>) {
  return createServerClient(projectUrl, publishableKey, {
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, {
            ...options, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
          }));
        } catch {
          // Server components cannot write cookies; middleware and route handlers can.
        }
      },
    },
  });
}

export async function createSupabaseServerClient() {
  const cookieStore = cookies();
  if (cookieStore.get(LIVE_DEMO_COOKIE)?.value === "1") {
    // Public live demo (lib/liveDemo.ts): always the sample hotspot business, never Supabase.
    return createDemoServerClient({
      get: (name) => (name === DEMO_ROLE_COOKIE ? "operator" : cookieStore.get(name)?.value),
    }) as unknown as RealClient;
  }
  if (DEMO_MODE) {
    // Local testing without Supabase keys (see lib/demo.ts).
    const store = cookies();
    return createDemoServerClient({
      get: (name) => store.get(name)?.value,
      set: (name, value) => store.set(name, value, { path: "/", sameSite: "lax", maxAge: 31536000 }),
    }) as unknown as RealClient;
  }
  const projectUrl = url();
  const publishableKey = key();
  if (!projectUrl || !publishableKey) throw new Error("Supabase is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.");

  return realClient(projectUrl, publishableKey, cookies());
}

export function isSupabaseConfigured() {
  return DEMO_MODE || Boolean(url() && key());
}
