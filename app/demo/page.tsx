import type { Metadata } from "next";
import { DemoStart } from "@/components/DemoStart";

export const metadata: Metadata = { title: "Live demo – PulseNet" };

export default function DemoPage() {
  return <DemoStart />;
}
