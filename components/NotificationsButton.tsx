"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { useOptionalStore } from "@/lib/store";

// The bell: shows routers that are offline and payments waiting for confirmation.
export function NotificationsButton({ className = "iconbtn" }: { className?: string }) {
  const store = useOptionalStore();
  const routers = store?.routers ?? [];
  const payments = store?.payments ?? [];
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const alerts = [
    ...routers.filter((r) => r.status !== "online").map((r) => ({ id: `r-${r.id}`, title: `${r.name} is offline`, sub: r.site || r.brand, href: "/dashboard/routers" })),
    ...payments.filter((p) => p.status === "pending").map((p) => ({ id: `p-${p.id}`, title: "Payment awaiting confirmation", sub: `${p.customer} · ${p.plan}`, href: "/dashboard/payments" })),
  ];
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div className="notif" ref={box}>
      <button className={className} aria-label="Notifications" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="bell" />
        {alerts.length > 0 && <span className="notif-dot" aria-hidden="true" />}
      </button>
      {open && (
        <div className="glass notif-panel" role="dialog" aria-label="Notifications">
          <div className="ct" style={{ marginBottom: 6 }}>Notifications</div>
          {alerts.map((a) => (
            <Link key={a.id} href={a.href} className="notif-item" onClick={() => setOpen(false)}><b>{a.title}</b><small>{a.sub}</small></Link>
          ))}
          {alerts.length === 0 && <p className="empty" style={{ padding: "8px 0" }}>You&apos;re all caught up. Offline routers and pending payments will show here.</p>}
        </div>
      )}
    </div>
  );
}
