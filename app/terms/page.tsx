import "../site.css";
import type { Metadata } from "next";
import { LEGAL, LegalPage, type LegalSection } from "@/components/site/LegalPage";

export const metadata: Metadata = { title: "Terms of use – PulseNet", description: "The terms for using PulseNet." };

const sections: LegalSection[] = [
  { id: "agreement", title: "The agreement", body: <>
    <p>These terms are an agreement between the hotspot business using PulseNet (“you”) and {LEGAL.company}, Lagos, Nigeria, the maker of PulseNet. By creating an account or using PulseNet you accept them, and confirm you may do so for your business.</p>
  </> },
  { id: "account", title: "Your account, staff and agents", body: <>
    <ul>
      <li>Give accurate business details and keep passwords safe. You are responsible for what your staff and agents do in PulseNet.</li>
      <li>Remove people from your team when they leave.</li>
    </ul>
  </> },
  { id: "plans", title: "Plans, trial and payment", body: <>
    <ul>
      <li>New businesses get a 14-day free trial. After it, a PulseNet plan is needed. Each plan’s router limit and price are shown on the Billing page.</li>
      <li>Invoices are due by the date shown. If an invoice is overdue, your dashboard becomes read-only until it is paid, but your Wi-Fi customers can keep logging in with their vouchers.</li>
      <li>Online payment of PulseNet invoices is not switched on yet; until it is, payment is arranged with us directly. We will give at least 30 days’ notice of any price change.</li>
      <li>If we later charge a fee on online sales made through PulseNet, it will be shown in your settings before it applies (it is currently 0%).</li>
    </ul>
  </> },
  { id: "wifi", title: "Selling Wi-Fi to your customers", body: <>
    <ul>
      <li>You set your own plans and prices and are responsible for the Wi-Fi service you sell: your internet connection, your routers, customer support, refunds and any licences, permits or tax your business needs.</li>
      <li>Your Wi-Fi customers deal with you, not with us. Tell them how their information is used, for example in a notice on your login page.</li>
      <li>Follow the law on internet access in your area, and do not use PulseNet to monitor the content of customers’ internet use.</li>
      <li>Payments from your customers go to your own payment gateway account (Paystack or Flutterwave) under that provider’s terms.</li>
    </ul>
  </> },
  { id: "acceptable", title: "Acceptable use", body: <>
    <p>Do not use PulseNet to break the law, defraud customers, resell or share vouchers in ways your plans don’t allow, try to get into other businesses’ data or our systems, upload harmful code, or overload PulseNet on purpose. We may suspend accounts that do.</p>
  </> },
  { id: "data", title: "Your data", body: <>
    <p>The information you and your customers create in PulseNet belongs to your business. You let us store and process it only to run PulseNet for you. Our <a href="/privacy">Privacy policy</a> explains how personal information is handled.</p>
  </> },
  { id: "service", title: "The service", body: <>
    <ul>
      <li>We work to keep PulseNet available, but cannot promise it will never be interrupted. Routers keep working for active sessions during short interruptions as far as the setup allows.</li>
      <li>PulseNet works with MikroTik routers set up as described in our guides; we are not responsible for router hardware, your internet provider or changes made outside PulseNet.</li>
      <li>We may add, change or remove features. If we remove something important to a paid plan, we will tell you first.</li>
    </ul>
  </> },
  { id: "ip", title: "Our property", body: <>
    <p>PulseNet, its design, name and logo belong to {LEGAL.company}. You may use PulseNet as these terms allow, but not copy, resell or take apart the software.</p>
  </> },
  { id: "ending", title: "Ending your account", body: <>
    <p>You can close your account at any time. We may suspend or close an account that seriously or repeatedly breaks these terms or stays unpaid for a long period, after warning you where we reasonably can. You can export your data before the account closes.</p>
  </> },
  { id: "liability", title: "Responsibility and limits", body: <>
    <p>PulseNet is provided as it is. As far as the law allows, we are not liable for indirect losses such as lost profits or lost sales, and our total liability for any claim is limited to what you paid us for PulseNet in the 12 months before it (or ₦50,000 if you have not paid anything). Nothing here limits liability that cannot be limited by law.</p>
  </> },
  { id: "law", title: "Law and disputes", body: <>
    <p>These terms are governed by the laws of the Federal Republic of Nigeria. Please contact us first if there is a problem; disputes that cannot be resolved go to the courts of Lagos State.</p>
  </> },
  { id: "changes", title: "Changes to these terms", body: <>
    <p>We may update these terms. We will change the date at the top and, for significant changes, tell business account owners at least 14 days before they take effect.</p>
  </> },
];

export default function Terms() {
  return <LegalPage title="Terms of use" intro="The rules for using PulseNet, in plain language." sections={sections} other={{ href: "/privacy", label: "Privacy policy" }} />;
}
