"use client";
import { useEffect } from "react";
import { useStore } from "@/lib/store";

// Shows why a change could not be saved to the database (real accounts only).
export function SyncNotice() {
  const { syncError, clearSyncError } = useStore();
  useEffect(() => {
    if (!syncError) return undefined;
    const t = window.setTimeout(clearSyncError, 9000);
    return () => window.clearTimeout(t);
  }, [syncError, clearSyncError]);
  if (!syncError) return null;
  return (
    <div className="sync-notice" role="alert">
      <span>{syncError}</span>
      <button type="button" onClick={clearSyncError} aria-label="Dismiss">Dismiss</button>
    </div>
  );
}
