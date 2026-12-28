import "../site.css";
import Link from "next/link";
import type { Metadata } from "next";
import { Logo } from "@/components/site/HomePage";
import { LEGAL } from "@/components/site/LegalPage";
import { BandwidthPlanner, VoucherCalculator } from "@/components/site/EngineerTools";

export const metadata: Metadata = {
  title: "Free tools for hotspot engineers – PulseNet",
  description: "Free calculators for Wi-Fi hotspot businesses and MikroTik engineers: voucher prices per GB, and the bandwidth and per-user speed limit a hotspot needs.",
};

export default function ToolsPage() {
  return (
    <main className="pn-site pn-legal pn-tools">
      <header className="pn-legal-head"><div className="pn-wrap">
        <Link href="/" className="pn-legal-brand" aria-label="PulseNet home"><Logo size={26} /><span>PulseNet</span></Link>
        <div className="pn-legal-actions"><Link href="/login">Sign in</Link><Link href="/signup" className="pn-legal-btn">Start free</Link></div>
      </div></header>

      <section className="pn-legal-hero"><div className="pn-wrap">
        <p className="pn-legal-kicker">Free tools</p>
        <h1>Tools for hotspot engineers</h1>
        <p className="pn-legal-lead">Quick calculators for pricing Wi-Fi vouchers and planning bandwidth. Free to use, no sign-up, and nothing you type is saved.</p>
        <nav className="pn-tools-jump" aria-label="Tools"><a href="#voucher-prices">Voucher prices</a><a href="#bandwidth">Bandwidth planner</a></nav>
      </div></section>

      <div className="pn-wrap pn-tools-body">
        <VoucherCalculator />
        <BandwidthPlanner />
        <section className="pn-tools-cta">
          <h2>Run your hotspot from one dashboard</h2>
          <p>PulseNet sells your vouchers, connects to your MikroTik routers and shows who's online and what you've earned. Free for 14 days.</p>
          <div><Link href="/signup" className="pn-legal-btn">Start free</Link><Link href="/demo" className="pn-tools-demo">Try the live demo</Link></div>
        </section>
      </div>

      <footer className="pn-legal-foot"><div className="pn-wrap">
        <span>© {new Date().getFullYear()} PulseNet, a product of {LEGAL.company}</span>
        <span><Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link> · <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a></span>
      </div></footer>
    </main>
  );
}
