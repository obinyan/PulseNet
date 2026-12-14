"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ActivityFeed } from "@/components/ActivityFeed";
import { Card } from "@/components/Cards";
import { PageHead } from "@/components/ui";
import { useAdmin } from "@/lib/admin-store";

function ActivityPage() {
  const { operators } = useAdmin();
  const params = useSearchParams();
  const business = params.get("business") || "";
  const name = operators.find((o) => o.id === business)?.business;
  const router = useRouter();
  const choose = (id: string) => router.replace(id ? `/admin/activity?business=${encodeURIComponent(id)}` : "/admin/activity");
  return (
    <>
      <PageHead title="Activity" sub={business ? `What happened at ${name || "this business"}` : "What happened across PulseNet, newest first"} />
      <Card title="Activity log">
        <label style={{ display: "block", marginBottom: 12, maxWidth: 360 }}>
          <span className="lb">Business</span>
          <select className="fi" value={business} onChange={(e) => choose(e.target.value)}>
            <option value="">All businesses</option>
            {operators.map((o) => <option key={o.id} value={o.id}>{o.business || "Unnamed business"}</option>)}
          </select>
        </label>
        <ActivityFeed key={business} source="/api/admin/activity" business={business} showBusiness={!business} />
        <p className="muted" style={{ fontSize: 12, margin: "12px 0 0" }}>Entries can’t be edited or deleted. Changes made automatically by routers and the system are not listed.</p>
      </Card>
    </>
  );
}

export default function Page() { return <Suspense fallback={null}><ActivityPage /></Suspense>; }
