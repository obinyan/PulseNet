import "./site.css";
import type { Metadata } from "next";
import { HomePage } from "@/components/site/HomePage";

export const metadata: Metadata = {
  title: "PulseNet – Wi-Fi billing for hotspot businesses",
  description: "Plans, vouchers, routers and payments for cafés, hostels, estates and campuses, managed from one dashboard.",
};

export default function Home() {
  return <HomePage />;
}
