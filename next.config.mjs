/** @type {import("next").NextConfig} */
export default {
  // Demo mode (see lib/demo.ts): only for `pnpm dev` with no Supabase keys. Never on in production builds.
  env: {
    PULSENET_DEMO: process.env.NODE_ENV !== "production" && !process.env.SUPABASE_URL ? "1" : "",
  },
};
