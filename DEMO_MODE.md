# PulseNet demo mode (local testing without Supabase)

Run `pnpm install` then `pnpm dev` **without** a `.env.local` file and open http://localhost:3000/dashboard.
You start signed in as an operator ("Tolu's Campus WiFi") with sample routers, plans, vouchers, agents,
sessions, customers and payments. Nothing connects to Supabase.

- Sign in on /login with any email and password → operator dashboard.
- Sign in on /admin with an email that starts with "admin" (for example admin@demo.test) → super-admin area.
- Sign out works as normal. Dashboard data is kept in this browser.
- Browser console: `pulsenetDemo.reset()` restores the sample data, `pulsenetDemo.empty()` shows empty screens.

Demo mode is decided in next.config.mjs: it is on only for `pnpm dev` when SUPABASE_URL is not set.
Production builds (`pnpm build`, Vercel) always have it off, so these files are safe to push.

Files involved: `lib/demo.ts` (new) and small checks in `lib/supabase-server.ts`, `middleware.ts`,
`lib/store.tsx` and `next.config.mjs`.

## Public live demo (the "Try live demo" buttons)

- Buttons on the website, the sign-in page and the sign-up page open `/demo`.
  The website's demo form picks **Hotspot business** (the dashboard) or **Wi-Fi customer**
  (the voucher login page of the sample hotspot, with sample codes to try).
- `/demo` sets the `pn-live-demo` cookie for 24 hours. While it is set, the server answers
  as the sample business "CityLink WiFi" without contacting Supabase, `/api/*` and `/admin`
  are closed, and the dashboard saves to its own browser key (`pulsenet.demo.v1`), so a real
  account's saved data on the same computer is never touched. The sample data resets after 24 hours.
- "Exit demo", "Sign out", or opening the sign-in / sign-up pages ends the demo.

## Who signs in where

| Page | For |
| --- | --- |
| `/` | Public website. Signed-in hotspot businesses go straight to `/dashboard`, the PulseNet team to `/admin`. |
| `/login`, `/signup` | Hotspot businesses: owners, staff and agents. |
| `/dashboard` | Hotspot businesses only. |
| `/admin` | The PulseNet team only (its own sign-in page; not linked from the website). |
| `/portal/<router>` | Wi-Fi customers: no account, they enter a voucher code. |
