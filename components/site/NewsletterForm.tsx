"use client";
import { useState } from "react";
import { NEWSLETTER_FORM_ACTION, SITE_EMAIL } from "@/lib/siteContent";

export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const submit = (event: React.FormEvent) => {
    if (NEWSLETTER_FORM_ACTION) return; // the browser sends the form to the email tool
    event.preventDefault();
    if (!email.trim()) return;
    if (!SITE_EMAIL) { setNote("Newsletter sign-ups are not open yet."); return; }
    const body = encodeURIComponent(`Please add ${email.trim()} to the PulseNet newsletter.`);
    window.location.href = `mailto:${SITE_EMAIL}?subject=${encodeURIComponent("Newsletter sign-up")}&body=${body}`;
  };
  return (
    <form className="pn-news" action={NEWSLETTER_FORM_ACTION || undefined} method="post" target={NEWSLETTER_FORM_ACTION ? "_blank" : undefined} onSubmit={submit}>
      <label><span className="pn-sr">Email address</span><input type="email" name="email" required placeholder="Enter email address" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
      <button type="submit" aria-label="Join the newsletter"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></button>
      {note && <p className="pn-news-note" role="status">{note}</p>}
    </form>
  );
}
