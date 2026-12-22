"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, PulseIcon } from "./icons";
import { useSearch } from "./SearchProvider";
import { NotificationsButton } from "./NotificationsButton";
import { PlugAIMark } from "./PlugAI";

export function MobileHeader() {
  const { open } = useSearch();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={`mhead ${scrolled ? "scrolled" : ""}`}>
      <Link href="/dashboard" className="brand" style={{ margin: 0 }}><PulseIcon size={34} /><span className="wm">PulseNet</span></Link>
      <div className="row" style={{ gap: 10 }}>
        <button className="iconbtn" aria-label="Ask Plug AI" onClick={() => window.dispatchEvent(new Event("plugai:open"))}><PlugAIMark size={22} color="#d3d9ff" accent="#ffffff" /></button>
        <button className="iconbtn" aria-label="Search" onClick={open}><Icon name="search" /></button>
        <NotificationsButton />
      </div>
    </header>
  );
}
