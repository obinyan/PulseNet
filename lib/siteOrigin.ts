/**
 * The address people are actually using, for links in emails (password reset, sign-up confirmation).
 * APP_URL wins if set. Otherwise the address of this request: on Vercel that is the real domain.
 * VERCEL_URL is NOT used: it is the per-deployment address, which Supabase does not allow,
 * so Supabase would send people to the home page instead.
 */
export function siteOrigin(request: Request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(request.url).origin;
}
