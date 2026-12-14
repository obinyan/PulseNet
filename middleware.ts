import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_MODE, DEMO_ROLE_COOKIE } from "@/lib/demo";
import { LIVE_DEMO_COOKIE } from "@/lib/liveDemo";

// Who goes where:
//   /            public website; signed-in hotspot businesses go to /dashboard, the PulseNet team to /admin
//   /login /signup  hotspot businesses (owners, staff, agents)
//   /dashboard   hotspot businesses only
//   /admin       the PulseNet team only (its own sign-in page)
//   /portal/...  Wi-Fi customers (no account; voucher login page of each hotspot)
//   /demo        public live demo (lib/liveDemo.ts)
export async function middleware(request: NextRequest) {
  const requestPath = request.nextUrl.pathname;
  if (request.cookies.get(LIVE_DEMO_COOKIE)?.value === "1") return liveDemoRouting(request);
  if (requestPath.startsWith("/api/")) return NextResponse.next();
  if (DEMO_MODE) return demoRouting(request);
  // Home page with no sign-in cookie at all: show the website without asking Supabase.
  if (requestPath === "/" && !request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) return NextResponse.next();
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    const path = request.nextUrl.pathname;
    if (path === "/dashboard" || path.startsWith("/dashboard/")) {
      const destination = request.nextUrl.clone();
      destination.pathname = "/login";
      destination.search = "";
      return NextResponse.redirect(destination);
    }
    if (path.startsWith("/admin/")) {
      const destination = request.nextUrl.clone();
      destination.pathname = "/admin";
      destination.search = "";
      return NextResponse.redirect(destination);
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, {
          ...options, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
        }));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const needsOperator = path === "/dashboard" || path.startsWith("/dashboard/");
  const needsAdmin = path.startsWith("/admin/");
  const redirectWithCookies = (destination: URL) => {
    const redirected = NextResponse.redirect(destination);
    response.cookies.getAll().forEach((cookie) => redirected.cookies.set(cookie));
    return redirected;
  };

  if (path === "/") {
    // Signed in? Skip the website and open the right workspace.
    if (!user) return response;
    const { data: me } = await supabase.from("profiles").select("role,status").eq("id", user.id).maybeSingle();
    if (me?.status !== "active") return response;
    const destination = request.nextUrl.clone();
    destination.search = "";
    if (me.role === "super_admin" || me.role === "support") { destination.pathname = "/admin"; return redirectWithCookies(destination); }
    if (["owner", "staff", "agent"].includes(me.role)) { destination.pathname = "/dashboard"; return redirectWithCookies(destination); }
    return response;
  }
  if (!needsOperator && !needsAdmin) return response;
  if (!user) {
    const destination = request.nextUrl.clone();
    destination.pathname = needsAdmin ? "/admin" : "/login";
    if (needsAdmin) destination.searchParams.set("next", path);
    return redirectWithCookies(destination);
  }

  const { data: profile } = await supabase.from("profiles").select("role,status").eq("id", user.id).maybeSingle();
  if (!profile || profile.status !== "active") {
    const destination = request.nextUrl.clone();
    destination.pathname = needsAdmin ? "/admin" : "/login";
    destination.search = "";
    return redirectWithCookies(destination);
  }

  if (["owner", "staff", "agent"].includes(profile.role)) {
    const { data: operatorId } = await supabase.rpc("current_operator_id");
    if (!operatorId) {
      const destination = request.nextUrl.clone();
      destination.pathname = "/login";
      destination.search = "";
      return redirectWithCookies(destination);
    }
  }

  if (needsAdmin && profile.role !== "super_admin" && profile.role !== "support") {
    const destination = request.nextUrl.clone();
    destination.pathname = "/dashboard";
    destination.search = "";
    return redirectWithCookies(destination);
  }
  if (needsOperator && (profile.role === "super_admin" || profile.role === "support")) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/admin";
    destination.search = "";
    return redirectWithCookies(destination);
  }

  return response;
}

// Local testing without Supabase keys (see lib/demo.ts): the demo login cookie decides who is signed in.
function demoRouting(request: NextRequest) {
  const role = request.cookies.get(DEMO_ROLE_COOKIE)?.value || "operator";
  const path = request.nextUrl.pathname;
  const needsOperator = path === "/dashboard" || path.startsWith("/dashboard/");
  const needsAdmin = path.startsWith("/admin/");
  const go = (pathname: string) => { const d = request.nextUrl.clone(); d.pathname = pathname; d.search = ""; return NextResponse.redirect(d); };
  if (path === "/") return role === "out" ? NextResponse.next() : go(role === "admin" ? "/admin" : "/dashboard");
  if (needsOperator && role === "out") return go("/login");
  if (needsOperator && role === "admin") return go("/admin");
  if (needsAdmin && role !== "admin") return go(role === "out" ? "/admin" : "/dashboard");
  return NextResponse.next();
}

// Public live demo: the visitor is the sample business. The PulseNet team area and the
// server API (real accounts, routers, payments) are closed to them.
function liveDemoRouting(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/api/")) return NextResponse.json({ error: "This is not available in the live demo." }, { status: 403 });
  if (path === "/admin" || path.startsWith("/admin/")) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/dashboard";
    destination.search = "";
    return NextResponse.redirect(destination);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/dashboard/:path*", "/admin/:path*", "/api/:path*"],
};
