"use client";
import { useEffect, useState } from "react";
import { DEMO_ROUTER_ID, exitLiveDemo, isLiveDemoBrowser } from "@/lib/liveDemo";

// Shown across the dashboard while a visitor uses the public live demo.
export function DemoBanner() {
  const [live, setLive] = useState(false);
  useEffect(() => { setLive(isLiveDemoBrowser()); }, []);
  if (!live) return null;
  return (
    <div className="demo-banner" role="region" aria-label="Live demo">
      <p><b>You’re exploring the live demo</b> as CityLink WiFi. Changes stay in this browser and reset after 24 hours.</p>
      <div className="demo-banner-actions">
        <a className="demo-banner-link" href={`/portal/${DEMO_ROUTER_ID}?demo=1`}>See the customer login page</a>
        <button type="button" className="demo-banner-primary" onClick={() => exitLiveDemo("/signup")}>Create your free account</button>
        <button type="button" onClick={() => exitLiveDemo("/")}>Exit demo</button>
      </div>
    </div>
  );
}
