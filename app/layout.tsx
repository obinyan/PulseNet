import type { Metadata } from "next";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { EmailLinkHandler } from "@/components/EmailLinkHandler";

export const metadata: Metadata = {
  title: "PulseNet",
  description: "Hotspot management platform",
  icons: { icon: [{ url: "/pulsenet-icon.svg", type: "image/svg+xml" }, { url: "/pulsenet-icon.png", type: "image/png" }], apple: "/pulsenet-icon-180.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Source+Serif+4:wght@400;600&display=swap" rel="stylesheet" />
      </head>
      <body><EmailLinkHandler />{children}<Analytics /></body>
    </html>
  );
}
