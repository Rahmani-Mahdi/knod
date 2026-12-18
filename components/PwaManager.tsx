"use client";

import React, { useEffect, useState } from "react";

export default function PwaManager() {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    setIsOffline(!navigator.onLine);

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((err) => {
        console.warn("Service worker registration failed:", err);
      });
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border px-4 py-1.5 text-xs font-medium shadow-md"
      style={{
        backgroundColor: "var(--surface)",
        color: "var(--ink-primary)",
        borderColor: "var(--border-subtle)",
      }}
    >
      Offline Mode — viewing cached graph
    </div>
  );
}
