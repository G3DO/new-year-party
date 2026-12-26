"use client";

import { useEffect, type ReactNode } from "react";

export default function RoomLayout({
  children,
}: {
  children: ReactNode;
}) {
  useEffect(() => {
    let isMounted = true;

    async function updatePresence() {
      if (!isMounted) return;

      try {
        const sessionToken = sessionStorage.getItem("guest_session_token");

        const headers: HeadersInit = sessionToken
          ? { "x-guest-session": sessionToken }
          : {};

        const response = await fetch("/api/room/presence", {
          method: "POST",
          cache: "no-store",
          headers,
        });

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));

          console.error(
            "ROOM PRESENCE HEARTBEAT ERROR:",
            data.error || "Не удалось обновить присутствие"
          );
        }
      } catch (error) {
        console.error("ROOM PRESENCE HEARTBEAT REQUEST ERROR:", error);
      }
    }

    void updatePresence();

    const interval = window.setInterval(() => {
      void updatePresence();
    }, 30000);

    return () => {
      isMounted = false;
      window.clearInterval(interval);
    };
  }, []);

  return <>{children}</>;
}