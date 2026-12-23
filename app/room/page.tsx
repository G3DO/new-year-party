
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Participant = {
  id: string;
  nickname: string;
  avatar_url: string | null;
  role: string;
  status: string;
};

const modules = [
  {
    title: "Общий чат",
    description: "Общение участников",
    active: true,
    path: "/room/chat",
  },
  {
    title: "Новогодний стол",
    description: "Блюда, аллергии и голосование",
    active: true,
    path: "/room/table",
  },
  {
    title: "Общий бюджет",
    description: "Взносы, расходы и статистика",
    active: true,
    path: "/room/finance",
  },
  {
    title: "Задачи",
    description: "Поручения, ответственные и сроки",
    active: true,
    path: "/room/tasks",
  },
  {
    title: "Музыка",
    description: "Общий плейлист и голосование за треки",
    active: true,
    path: "/room/music",
  },
  {
    title: "Активности",
    description: "Скоро здесь появится модуль",
    active: false,
    path: "",
  },
];

export default function RoomPage() {
  const router = useRouter();
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function checkAccess() {
      try {
        const sessionToken = sessionStorage.getItem("guest_session_token");

        const response = await fetch("/api/guest/me", {
          cache: "no-store",
          headers: sessionToken
            ? { "x-guest-session": sessionToken }
            : {},
        });

        if (response.status === 401) {
          if (sessionToken) {
            sessionStorage.removeItem("guest_session_token");
          }

          router.replace("/invite");
          return;
        }

        if (!response.ok) {
          throw new Error("Не удалось проверить доступ");
        }

        const data = await response.json();
        setParticipant(data.participant);
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
      }
    }

    checkAccess();
  }, [router]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#10090d] text-[#c8aa77]">
        Проверяем доступ...
      </main>
    );
  }

  if (!participant) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#10090d] px-6 text-center text-white">
        Не удалось загрузить комнату. Попробуй обновить страницу.
      </main>
    );
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#10090d] bg-[url('/images/new-year-bg.png')] bg-cover bg-center bg-fixed px-5 py-10 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[#10090d]/55" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,#54233355,transparent_65%)]" />

      <div className="relative mx-auto max-w-6xl">
        <p className="mb-3 text-center text-xs tracking-[0.4em] text-[#c8aa77]">
          PRIVATE PARTY · 2027
        </p>

        <h1 className="text-center text-4xl font-semibold tracking-wide sm:text-6xl">
          NEW YEAR PARTY
        </h1>

        <p className="mt-4 text-center text-sm tracking-widest text-white/55">
          Начнём новый год вместе.
        </p>

        <div className="mt-14 rounded-3xl border border-[#c8aa77]/30 bg-[#24151d]/70 p-8 text-center shadow-2xl backdrop-blur-md">
          <p className="text-sm text-white/50">РАДЫ ТЕБЯ ВИДЕТЬ</p>

          <h2 className="mt-3 text-3xl font-medium text-[#e4c995]">
            {participant.nickname}
          </h2>

          <p className="mt-3 text-sm text-white/50">
            Ты в общей комнате NEW YEAR PARTY
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((item) => (
            <button
              key={item.title}
              type="button"
              disabled={!item.active}
              onClick={() => router.push(item.path)}
              className={`rounded-2xl border p-7 text-center transition backdrop-blur-md ${
                item.active
                  ? "border-[#c8aa77]/50 bg-[#39232b]/80 hover:border-[#e4c995] hover:bg-[#4a2d37] cursor-pointer"
                  : "border-[#c8aa77]/20 bg-[#24151d]/60 opacity-60 cursor-not-allowed"
              }`}
            >
              <h3 className="text-lg text-[#e4c995]">{item.title}</h3>
              <p className="mt-2 text-xs text-white/40">
                {item.description}
              </p>
            </button>
          ))}
        </div>

        <p className="mt-14 text-center text-xs tracking-widest text-white/30">
          31 ДЕКАБРЯ 2026 · 2027
        </p>
      </div>
    </main>
  );
}
