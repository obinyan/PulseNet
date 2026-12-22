// Content for the public website (the home page at "/").
// Edit the values here; the page picks them up automatically.
// Any link left as "" shows on the page but goes nowhere yet ("#").

// Your support email (shown in the footer, used by "Contact" and the newsletter fallback).
export const SITE_EMAIL = "";

// Set a price (e.g. "₦10,000") to show it. Leave null and the card shows "Coming soon".
export const PLANS: { id: string; name: string; price: string | null; period: string; blurb: string; cta: "signup" | "contact"; featured?: boolean }[] = [
  { id: "starter", name: "Starter", price: null, period: "per month", blurb: "For a single hotspot location.", cta: "signup" },
  { id: "growth", name: "Growth", price: null, period: "per month", blurb: "For several locations and a sales team.", cta: "signup", featured: true },
  { id: "network", name: "Network", price: null, period: "per month", blurb: "For estates, campuses and large sites.", cta: "contact" },
];

export const COMPANY_LINKS = [
  { label: "About", url: "" },
  { label: "Contact", url: SITE_EMAIL ? `mailto:${SITE_EMAIL}` : "" },
  { label: "Privacy policy", url: "/privacy" },
  { label: "Terms", url: "/terms" },
];

// Social profiles: paste the full link for each.
export const SOCIAL_LINKS: Record<"instagram" | "linkedin" | "tiktok" | "x" | "facebook" | "pinterest", string> = {
  instagram: "",
  linkedin: "",
  tiktok: "",
  x: "",
  facebook: "",
  pinterest: "",
};

// Newsletter: paste the form "action" link from your email tool (Mailchimp, Brevo, Formspree…).
// The email box is sent as "email". Until it is set, the form opens an email to SITE_EMAIL
// (or says sign-ups are not open yet if SITE_EMAIL is empty too).
export const NEWSLETTER_FORM_ACTION = "";
