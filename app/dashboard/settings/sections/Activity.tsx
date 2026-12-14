"use client";
import { ActivityFeed } from "@/components/ActivityFeed";
import { Card } from "@/components/Cards";
import { ACTIVITY_GROUPS } from "@/lib/activityLabels";
import { DEMO_OPERATOR_ID, demoActivity } from "@/lib/demo";
import { useStore } from "@/lib/store";

// The business's own activity log: who on the team did what, and when. Owners only.
export function Activity() {
  const { mode, role } = useStore();
  if (mode === "server" && role !== "owner") {
    return <Card title="Activity log"><p className="muted" style={{ margin: 0 }}>Only the business owner can see the activity log.</p></Card>;
  }
  return (
    <Card title="Activity log">
      <ActivityFeed
        source="/api/activity"
        groups={ACTIVITY_GROUPS.filter((g) => g.id !== "admin")}
        sample={mode === "server" ? undefined : demoActivity(DEMO_OPERATOR_ID)}
      />
      <p className="muted" style={{ fontSize: 12, margin: "12px 0 0" }}>Entries can’t be edited or deleted. Changes made automatically by your routers are not listed.</p>
    </Card>
  );
}
