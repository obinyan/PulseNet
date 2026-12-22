import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./HomePage";

// Shared layout for the Privacy policy and Terms of use (public pages, same look as the home page).
export const LEGAL = { company: "PlugNet Web Enterprise", email: "plugnetwebenterprise@gmail.com", updated: "19 December 2026" };
export type LegalSection = { id: string; title: string; body: ReactNode };

export function LegalPage({ title, intro, sections, other }: { title: string; intro: string; sections: LegalSection[]; other: { href: string; label: string } }) {
  return (
    <main className="pn-site pn-legal">
      <header className="pn-legal-head"><div className="pn-wrap">
        <Link href="/" className="pn-legal-brand" aria-label="PulseNet home"><Logo size={26} /><span>PulseNet</span></Link>
        <div className="pn-legal-actions"><Link href="/login">Sign in</Link><Link href="/signup" className="pn-legal-btn">Create account</Link></div>
      </div></header>

      <section className="pn-legal-hero"><div className="pn-wrap">
        <p className="pn-legal-kicker">PulseNet</p>
        <h1>{title}</h1>
        <p className="pn-legal-lead">{intro}</p>
        <p className="pn-legal-updated">Last updated {LEGAL.updated}</p>
      </div></section>

      <div className="pn-wrap pn-legal-grid">
        <nav className="pn-legal-toc" aria-label="On this page">
          <b>On this page</b>
          {sections.map((s) => <a key={s.id} href={`#${s.id}`}>{s.title}</a>)}
        </nav>
        <div className="pn-legal-body">
          {sections.map((s) => <section key={s.id} id={s.id}><h2>{s.title}</h2>{s.body}</section>)}
          <p className="pn-legal-note">This is a plain-language summary written to be accurate today. If anything is unclear, email <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>. See also our <Link href={other.href}>{other.label}</Link>.</p>
        </div>
      </div>

      <footer className="pn-legal-foot"><div className="pn-wrap">
        <span>© {new Date().getFullYear()} PulseNet, a product of {LEGAL.company}</span>
        <span><Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link> · <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a></span>
      </div></footer>
    </main>
  );
}
