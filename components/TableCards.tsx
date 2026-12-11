"use client";
import { useEffect } from "react";

// Phones: tables wider than the screen turn into cards (see "Fix 1" in globals.css).
// This copies each column heading onto its cells (data-label) so every value keeps its label,
// and marks a table as "cards" only when it does not fit the screen.
export function TableCards() {
  useEffect(() => {
    let frame = 0;
    const apply = () => {
      frame = 0;
      document.querySelectorAll<HTMLElement>(".scroll").forEach((scroll) => {
        const inner = scroll.firstElementChild as HTMLElement | null;
        const needed = inner ? parseFloat(inner.style.minWidth || "0") : 0;
        const tooWide = needed > 0 && needed > scroll.clientWidth + 1 && window.innerWidth <= 760;
        if (tooWide) scroll.setAttribute("data-cards", ""); else scroll.removeAttribute("data-cards");
      });
      document.querySelectorAll<HTMLElement>(".tb.h").forEach((head) => {
        const labels = Array.from(head.children).map((cell) => (cell.textContent || "").trim());
        let row = head.nextElementSibling as HTMLElement | null;
        while (row) {
          if (row.classList.contains("tb") && !row.classList.contains("h")) {
            Array.from(row.children).forEach((cell, i) => {
              const label = labels[i] || "";
              if (label && cell.getAttribute("data-label") !== label) cell.setAttribute("data-label", label);
              if (!label && cell.hasAttribute("data-label")) cell.removeAttribute("data-label");
            });
          }
          row = row.nextElementSibling as HTMLElement | null;
        }
      });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(apply); };
    apply();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    return () => { observer.disconnect(); window.removeEventListener("resize", schedule); if (frame) cancelAnimationFrame(frame); };
  }, []);
  return null;
}
