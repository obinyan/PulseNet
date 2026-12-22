import "../site.css";
import type { Metadata } from "next";
import { LEGAL, LegalPage, type LegalSection } from "@/components/site/LegalPage";

export const metadata: Metadata = { title: "Privacy policy – PulseNet", description: "How PulseNet collects, uses and protects personal information." };

const sections: LegalSection[] = [
  { id: "who", title: "Who we are", body: <>
    <p>PulseNet is Wi-Fi billing software for hotspot businesses (cafés, hostels, estates, campuses and offices), made and run by {LEGAL.company}, Lagos, Nigeria (“we”, “us”). This policy explains what personal information PulseNet handles and why. We follow the Nigeria Data Protection Act 2023 (NDPA).</p>
    <p>Contact: <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>.</p>
  </> },
  { id: "roles", title: "Hotspot businesses and their Wi-Fi customers", body: <>
    <p>PulseNet is used by two groups of people, and our role differs for each:</p>
    <ul>
      <li><b>Hotspot businesses and their staff and agents</b> (the people with a PulseNet account): we decide how their account information is used, so we are its <b>data controller</b>.</li>
      <li><b>Wi-Fi customers</b> who buy a plan or use a voucher on a hotspot: the hotspot business decides how its Wi-Fi is sold and used, so it is the <b>controller</b>, and we are its <b>processor</b>. We only use this information to run PulseNet for that business.</li>
    </ul>
    <p>If you are a Wi-Fi customer with a question about your information, please contact the business that runs the hotspot first. We will help them answer you.</p>
  </> },
  { id: "collect", title: "What we collect", body: <>
    <p><b>From hotspot businesses:</b></p>
    <ul>
      <li>Account details: business name, your name, email, phone, password (stored only in scrambled form by our sign-in provider), country, currency, address and logo.</li>
      <li>What you set up: routers, plans, vouchers, sales agents (name, phone, email, area, commission), branding and settings.</li>
      <li>Your PulseNet plan, invoices and payment records. If you connect your own payment gateway, its public key is stored; secret keys are kept on our servers, never in the browser.</li>
      <li>Activity history (who changed what, and when) and support requests.</li>
    </ul>
    <p><b>About Wi-Fi customers, through the hotspot:</b></p>
    <ul>
      <li>The voucher or plan used, and session records sent by the router: start and end time, the device’s network (MAC) address and internet address, and the amount of data used.</li>
      <li>If online payment is switched on by the business: the plan bought and the payment reference. Card details are handled by the payment provider and never stored by PulseNet.</li>
    </ul>
    <p>We do not record the websites Wi-Fi customers visit or the content of their internet use.</p>
  </> },
  { id: "use", title: "How we use it", body: <>
    <ul>
      <li>To run PulseNet: sign businesses in, manage routers, plans and vouchers, check vouchers when customers connect, track sessions and data limits, show sales and reports, and bill each business for its PulseNet plan.</li>
      <li>To keep PulseNet secure and working: prevent misuse and voucher sharing, investigate faults, and keep records of important changes.</li>
      <li>To contact hotspot businesses about their account, plan, security and important changes.</li>
    </ul>
    <p>Our lawful bases under the NDPA are providing the service (contract), our legitimate interest in a secure and reliable service, consent where we ask for it, and legal obligations. We do not sell personal information or use it for advertising.</p>
  </> },
  { id: "share", title: "Who we share it with", body: <>
    <ul>
      <li><b>Supabase:</b> database and sign-in.</li>
      <li><b>Vercel:</b> hosting of the PulseNet website, dashboard and Wi-Fi login pages.</li>
      <li><b>The hotspot business:</b> sees its own customers’ sessions, sales and vouchers, never other businesses’.</li>
      <li><b>Payment providers</b> (Paystack, Flutterwave) when a business connects one or online payment is switched on.</li>
      <li><b>Email and SMS providers</b> (such as Resend and Termii) for alerts and account emails, once switched on.</li>
    </ul>
    <p>We may also share information if the law requires it, to protect people’s safety, or as part of a sale or merger of our business (this policy would continue to apply).</p>
  </> },
  { id: "transfers", title: "Where it is stored", body: <>
    <p>Some providers store or process information outside Nigeria (for example in Europe or the United States). We rely on the safeguards the NDPA allows, such as the providers’ data protection terms.</p>
  </> },
  { id: "keep", title: "How long we keep it", body: <>
    <ul>
      <li>Business accounts and their setup: while the account is open, then deleted within 90 days of closing (backups roll off within a further 30 days), except records we must keep by law, such as invoices.</li>
      <li>Wi-Fi session records: up to 12 months, so businesses can answer questions about usage and sales, unless the law requires longer.</li>
    </ul>
  </> },
  { id: "security", title: "How we protect it", body: <>
    <p>Information is encrypted in transit; each business can only see its own data; staff see only what their role allows; secret keys stay on our servers. If a breach affects personal information, we will tell the businesses affected and, where required, the Nigeria Data Protection Commission, without undue delay.</p>
  </> },
  { id: "rights", title: "Your rights", body: <>
    <p>Under the NDPA you can ask to see, correct or delete your personal information, receive a copy, object to or limit how it is used, and withdraw consent. Email <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a> and we will reply within 30 days (Wi-Fi customers: please start with the hotspot business). You can also complain to the Nigeria Data Protection Commission (<a href="https://ndpc.gov.ng" target="_blank" rel="noopener noreferrer">ndpc.gov.ng</a>).</p>
  </> },
  { id: "cookies", title: "Cookies", body: <>
    <p>PulseNet uses only cookies it needs to work, such as keeping businesses signed in, and browser storage for the live demo. No advertising or tracking cookies.</p>
  </> },
  { id: "children", title: "Children", body: <>
    <p>PulseNet accounts are for businesses and adults. Hotspot businesses that serve children (for example schools or hostels) are responsible for having the consent the law requires for those users.</p>
  </> },
  { id: "changes", title: "Changes to this policy", body: <>
    <p>We will update this page when PulseNet changes and change the date at the top. For significant changes we will tell business account owners before they take effect.</p>
  </> },
];

export default function Privacy() {
  return <LegalPage title="Privacy policy" intro="What PulseNet collects about hotspot businesses and their Wi-Fi customers, why, and the choices you have." sections={sections} other={{ href: "/terms", label: "Terms of use" }} />;
}
