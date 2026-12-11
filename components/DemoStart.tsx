"use client";
import { useEffect, useState } from "react";
import { DEMO_ROUTER_ID, startLiveDemo } from "@/lib/liveDemo";

// /demo?view=business (dashboard) or /demo?view=customer (the Wi-Fi login page customers see).
export function DemoStart() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const view = params.get("view") === "customer" ? "customer" : "business";
      startLiveDemo(params.get("fresh") === "1");
      window.location.replace(view === "customer" ? `/portal/${DEMO_ROUTER_ID}?demo=1` : "/dashboard");
    } catch {
      setFailed(true);
    }
  }, []);
  return (
    <main className="stage" style={{ display: "grid", placeItems: "center", padding: 24 }}>
      <div className="glass" style={{ maxWidth: 420, textAlign: "center" }} aria-live="polite">
        <h1 style={{ font: "600 22px Inter,sans-serif", margin: "0 0 10px" }}>{failed ? "The demo could not start" : "Opening the live demo…"}</h1>
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>{failed ? "Your browser may be blocking cookies or site storage for this page. Allow them and try again." : "Setting up CityLink WiFi, a sample hotspot business, in your browser."}</p>
        {failed && <p style={{ margin: "16px 0 0" }}><a href="/" style={{ color: "#fff", textDecoration: "underline" }}>Back to the website</a></p>}
      </div>
    </main>
  );
}
