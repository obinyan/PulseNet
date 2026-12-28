import Link from "next/link";
import { COMPANY_LINKS, PLANS, SITE_EMAIL, SOCIAL_LINKS } from "@/lib/siteContent";
import { NewsletterForm } from "./NewsletterForm";
import { BackToTop } from "./BackToTop";

const link = (url: string | undefined) => url || "#";

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={Math.round((size * 165) / 190)} viewBox="0 0 190 165" fill="none" stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 72H45L78 7L108 158L138 72H183" />
    </svg>
  );
}

const Arrow = ({ color = "currentColor" }: { color?: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
);

const INDUSTRIES: [string, React.ReactNode][] = [
  ["Cafés", <path key="c" d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Zm13 2h2a2 2 0 0 1 0 4h-2" />],
  ["Hostels", <path key="h" d="M3 20V9h18v11M3 14h18M7 9V5h10v4" />],
  ["Estates", <path key="e" d="M3 21V10l9-6 9 6v11M9 21v-6h6v6" />],
  ["Campuses", <path key="u" d="m2 9 10-5 10 5-10 5L2 9Zm4 2v5c3 2 9 2 12 0v-5" />],
  ["Offices", <path key="o" d="M4 21V5l8-2 8 2v16M9 21v-4h6v4M8 8h1m6 0h1M8 12h1m6 0h1" />],
];

const SOCIALS: [keyof typeof SOCIAL_LINKS, string, React.ReactNode][] = [
  ["instagram", "Instagram", <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /></>],
  ["linkedin", "LinkedIn", <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M8 10.5V17M8 7.5v.01M12 17v-6.5M12 13.5c0-1.7 1.2-3 2.8-3S17 11.6 17 13.3V17" /></>],
  ["tiktok", "TikTok", <path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5M14 4c.4 2.4 2 4 4.5 4.3" />],
  ["x", "X", <path d="M4 4l16 16M20 4 4 20" />],
  ["facebook", "Facebook", <path d="M14 21v-8h3l.5-3.5H14V7.8c0-1 .3-1.8 1.8-1.8H18V3.1A24 24 0 0 0 15.4 3C12.9 3 11 4.5 11 7.4v2.1H8V13h3v8" />],
  ["pinterest", "Pinterest", <><circle cx="12" cy="12" r="9" /><path d="M10.5 20l1.8-7.5M12.3 12.5c-.3-1.6.5-3.5 2.2-3.5 1.5 0 2 1.2 2 2.4 0 2-1.2 3.6-2.8 3.6-1 0-1.6-.7-1.4-1.6" /></>],
];

function HeroScene() {
  return (
    <svg className="pn-scene" viewBox="0 0 1340 640" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <rect width="1340" height="640" fill="#0A1A8A" />
      <circle cx="1040" cy="120" r="260" fill="#3B50C8" opacity=".35" />
      <circle cx="1040" cy="120" r="150" fill="#3B50C8" opacity=".35" />
      <g fill="#8EA0FF" opacity=".55"><circle cx="160" cy="90" r="1.6" /><circle cx="420" cy="60" r="1.2" /><circle cx="610" cy="140" r="1.4" /><circle cx="820" cy="70" r="1.2" /><circle cx="1240" cy="230" r="1.6" /><circle cx="300" cy="200" r="1.1" /></g>
      <g fill="none" stroke="#D3D9FF" strokeLinecap="round" strokeWidth="6"><path d="M985 250a80 80 0 0 1 110 0" opacity=".9" /><path d="M955 220a120 120 0 0 1 170 0" opacity=".6" /><path d="M925 190a160 160 0 0 1 230 0" opacity=".35" /></g>
      <path d="M1040 262v190" stroke="#D3D9FF" strokeWidth="6" /><path d="M1010 452l30-130 30 130" fill="none" stroke="#D3D9FF" strokeWidth="5" />
      <g fill="#000B52">{[[0, 470, 120], [110, 430, 90], [190, 500, 140], [320, 450, 80], [390, 520, 160], [540, 470, 100], [630, 510, 150], [770, 440, 90], [850, 490, 140], [980, 452, 120], [1090, 500, 110], [1190, 460, 150]].map(([x, y, w]) => <rect key={x} x={x} y={y} width={w} height={640 - y} />)}</g>
      <g fill="#8EA0FF" opacity=".5">{[[130, 455], [160, 480], [345, 475], [560, 495], [590, 525], [790, 470], [1210, 485], [1250, 515], [1010, 480]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="10" height="8" />)}</g>
    </svg>
  );
}

export function HomePage() {
  return (
    <div className="pn-site">
      <header className="pn-header">
        <div className="pn-header-inner">
          <nav className="pn-nav" aria-label="Main">
              <Link href="/" className="pn-brand" aria-label="PulseNet home"><Logo />PulseNet</Link>
              <div className="pn-nav-links">
                <a href="#" className="active">Home</a><a href="#features">Features</a><a href="#how">How it works</a><a href="#pricing">Pricing</a><Link href="/tools">Free tools</Link><a href="#contact">Contact</a>
              </div>
              <div className="pn-nav-actions">
                <Link href="/login" className="pn-nav-signin">Sign in</Link>
                <Link href="/signup" className="pn-pill white">Start free</Link>
              </div>
            </nav>
        </div>
      </header>

      {/* HERO */}
      <section className="pn-hero-wrap">
        <div className="pn-hero">
          <HeroScene />
          <div className="pn-hero-inner">
            <div className="pn-hero-copy">
              <span className="pn-tag light">Wi-Fi billing for hotspot businesses</span>
              <h1>Sell Wi-Fi That <br />Just Works.</h1>
              <p>Plans, vouchers, routers and payments for cafés, hostels, estates and campuses, managed from one simple dashboard.</p>
              <Link href="/demo" className="pn-cta">Try the live demo <span><Arrow color="#fff" /></span></Link>
            </div>
          </div>
          <a href="#customers" className="pn-hero-chip"><span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01" /></svg></span>Buying Wi-Fi? Here’s how to connect</a>
          <div className="pn-hero-card">
            <div className="pn-voucher" aria-hidden="true"><small>VOUCHER</small><b>HX7-2K9</b><small>1 day · 10 Mbps</small></div>
            <div className="pn-hero-card-copy">
              <div><span className="pn-avatars" aria-hidden="true"><i>O</i><i>S</i><i>A</i></span><b>3 roles</b></div>
              <p>Owners, staff and agents each sign in to the same hotspot dashboard.</p>
            </div>
          </div>
        </div>
      </section>

      {/* BUILT FOR */}
      <section className="pn-wrap pn-industries" aria-label="Built for">
        {INDUSTRIES.map(([label, icon]) => <span key={label}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#3B50C8" strokeWidth="2" aria-hidden="true">{icon}</svg>{label}</span>)}
      </section>

      {/* FEATURES */}
      <section id="features" className="pn-wrap pn-section">
        <div className="pn-section-head"><span className="pn-tag">+ Features</span><h2>Smart Billing, Simple Control <br /><span>For Every Hotspot You Run</span></h2></div>
        <div className="pn-grid3">
          <article className="pn-card light">
            <div><div className="pn-card-top"><h3>Vouchers In <br />Seconds</h3><span className="pn-card-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0B1033" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg></span></div><p>Create a batch of codes for any plan, print or share them, and see which ones are used.</p></div>
            <div className="pn-card-stat"><b>3</b><span>limits per plan: time, speed and data</span></div>
          </article>
          <article className="pn-card blue">
            <div className="pn-phone" aria-hidden="true"><i /><b>CityLink WiFi</b><span /><span className="dark" /></div>
            <div className="pn-card-narrow"><h3>Your Brand On <br />The Login Page</h3><p>Customers see your logo, colours and welcome message when they connect.</p></div>
            <span className="pn-chip"><b>Custom</b> colours &amp; logo</span>
          </article>
          <article className="pn-card navy">
            <div><b className="pn-card-big">Live</b><p>See today’s sales, active sessions and offline routers the moment you open the app.</p></div>
            <div className="pn-bars" aria-hidden="true">{[55, 75, 40, 95, 70, 85].map((h, i) => <span key={i} className={i % 2 ? "alt" : ""} style={{ height: `${h}%` }} />)}</div>
          </article>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="pn-wrap pn-section">
        <div className="pn-section-head"><span className="pn-tag">+ How it works</span><h2>From Router To Revenue <br /><span>In Three Simple Steps</span></h2></div>
        <ol className="pn-grid3 pn-steps">
          <li><span>1</span><h3>Add your routers</h3><p>Name each hotspot location and get its own branded login link.</p></li>
          <li><span>2</span><h3>Set plans &amp; vouchers</h3><p>Price by hour, day or week, cap speed and data, then print codes.</p></li>
          <li><span className="accent">3</span><h3>Customers connect</h3><p>They join your Wi-Fi, enter a code and get online. You see every sale.</p></li>
        </ol>
      </section>

      {/* TWO WAYS IN */}
      <section id="customers" className="pn-wrap pn-section">
        <h2 className="pn-center-h2">One Platform, <br /><span>Two Simple Ways In</span></h2>
        <div className="pn-grid2">
          <article className="pn-way navy">
            <span className="pn-way-tag">FOR HOTSPOT BUSINESSES</span>
            <h3>Run your Wi-Fi business</h3>
            <p>Owners, staff and sales agents sign in to manage routers, plans, vouchers, customers and payments.</p>
            <div className="pn-row"><Link href="/login" className="pn-pill white">Sign in</Link><Link href="/signup" className="pn-pill outline-light">Create an account</Link></div>
          </article>
          <article className="pn-way light">
            <span className="pn-way-tag">FOR WI-FI CUSTOMERS</span>
            <h3>Get online in a minute</h3>
            <ol><li>Join the hotspot’s Wi-Fi network.</li><li>Your phone opens its login page.</li><li>Enter your voucher code and connect.</li></ol>
            <p className="small">No PulseNet account needed. Buy vouchers from the hotspot or its agents.</p>
          </article>
        </div>
      </section>

      {/* DEMO */}
      <section id="demo" className="pn-wrap pn-section">
        <div className="pn-demo">
          <svg className="pn-demo-arcs" width="420" height="260" viewBox="0 0 420 260" fill="none" aria-hidden="true"><path d="M60 200a200 200 0 0 1 300 0M110 240a130 130 0 0 1 200 0" stroke="#fff" strokeWidth="14" strokeLinecap="round" /></svg>
          <div className="pn-demo-copy">
            <h2>See PulseNet with <br />sample data</h2>
            <p>Explore “CityLink WiFi”, a sample hotspot business. No sign-up. Changes stay in your browser and reset after 24 hours.</p>
          </div>
          <form className="pn-demo-form" action="/demo" method="get" aria-label="Open the live demo">
            <b>Open the live demo</b>
            <fieldset>
              <legend>See it as</legend>
              <label><input type="radio" name="view" value="business" defaultChecked /><span>Hotspot business<small>The dashboard</small></span></label>
              <label><input type="radio" name="view" value="customer" /><span>Wi-Fi customer<small>The login page</small></span></label>
            </fieldset>
            <button type="submit">Open demo</button>
          </form>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" className="pn-wrap pn-section pn-last">
        <div className="pn-section-head"><span className="pn-tag">+ Pricing</span><h2>Simple Plans That Grow <br /><span>With Your Hotspots</span></h2></div>
        <div className="pn-grid3">
          {PLANS.map((plan) => (
            <article key={plan.id} className={`pn-plan${plan.featured ? " featured" : ""}`}>
              <span className="pn-plan-name">{plan.name}</span>
              <div className="pn-plan-price">{plan.price ? <>{plan.price} <small>{plan.period}</small></> : "Coming soon"}</div>
              <p>{plan.blurb}</p>
              {plan.cta === "contact"
                ? <a href={link(COMPANY_LINKS.find((item) => item.label === "Contact")?.url)} className="pn-plan-btn">Talk to us</a>
                : <Link href="/signup" className="pn-plan-btn">Start free</Link>}
            </article>
          ))}
        </div>
      </section>

      {/* FOOTER */}
      <footer id="contact" className="pn-footer-wrap">
        <div className="pn-footer">
          <div className="pn-wrap pn-footer-cta">
            <h2>Ready to sell Wi-Fi <br />the easy way?</h2>
            <div className="pn-row"><Link href="/signup" className="pn-pill white">Start free</Link><Link href="/demo" className="pn-pill outline-light">Try the live demo</Link></div>
          </div>
          <div className="pn-wrap pn-footer-grid">
            <div><span className="pn-brand"><Logo />PulseNet</span><p>Wi-Fi billing and hotspot management for growing businesses.</p></div>
            <nav aria-label="Product"><b>Product</b><a href="#features">Features</a><a href="#how">How it works</a><a href="#pricing">Pricing</a><Link href="/demo">Live demo</Link><Link href="/tools">Free tools</Link></nav>
            <nav aria-label="Company"><b>Company</b>{COMPANY_LINKS.map((item) => <a key={item.label} href={link(item.url)}>{item.label}</a>)}<Link href="/login">Sign in</Link></nav>
            <div>
              <b>Join our newsletter</b>
              <NewsletterForm />
              <div className="pn-socials">
                {SOCIALS.map(([key, label, icon]) => (
                  <a key={key} href={link(SOCIAL_LINKS[key])} aria-label={label} target={SOCIAL_LINKS[key] ? "_blank" : undefined} rel="noreferrer"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg></a>
                ))}
              </div>
            </div>
          </div>
          <div className="pn-wrap pn-footer-bottom">
            <span>© {new Date().getFullYear()} PulseNet</span>
            <span><a href={link(COMPANY_LINKS.find((item) => item.label === "Privacy policy")?.url)}>Privacy</a> · <a href={link(COMPANY_LINKS.find((item) => item.label === "Terms")?.url)}>Terms</a>{SITE_EMAIL && <> · <a href={`mailto:${SITE_EMAIL}`}>{SITE_EMAIL}</a></>}</span>
          </div>
        </div>
      </footer>
      <BackToTop />
    </div>
  );
}
