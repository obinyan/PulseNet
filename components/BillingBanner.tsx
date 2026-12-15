"use client";
import Link from "next/link";
import { billingHeadline, daysLeft } from "@/lib/billing";
import { useStore } from "@/lib/store";

// Tells the business when its trial is ending, a payment is due, or changes are paused.
export function BillingBanner() {
  const { billing, mode } = useStore();
  if (mode !== "server" || !billing) return null;
  const soon = billing.effective === "trial" && daysLeft(billing.endsAt) <= 5;
  if (!soon && billing.effective !== "due" && billing.effective !== "locked") return null;
  const tone = billing.effective === "locked" ? "bill-locked" : billing.effective === "due" ? "bill-due" : "";
  return (
    <div className={`bill-banner ${tone}`} role="status">
      <span>{billingHeadline(billing)}.{billing.effective === "locked" ? " Your customers can still log in." : ""}</span>
      <Link href="/dashboard/settings?s=billing">{billing.effective === "trial" ? "Choose a plan" : "Pay now"}</Link>
    </div>
  );
}
