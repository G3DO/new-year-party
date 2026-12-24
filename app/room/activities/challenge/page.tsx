"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Session = {
  id: string;
  status: "waiting" | "active" | "finished";
  current_round: number;
  created_by: string;
};

type Participant = {
  id: string;
  nickname: string;
  avatar_url: string | null;
  role: string;
  status: string;
};

export default function ChallengePage() {
  const router = useRouter();

  const [session, setSession] = useState<Session | null>(null);
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [starting, setStarting] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [error, setError] = useState("");

  const isHost =
    participant?.role === "CREATOR" || participant?.role === "SUPPORT";

  const getAuthHeaders = useCallback((): HeadersInit => {
    const guestToken = sessionStorage.getItem("guest_session_token");

    return guestToken
      ? { "x-guest-session": guestToken }
      : {};
  }, []);

  const loadData = useCallback(async () => {
    try {
      setError("");

      const headers = getAuthHeaders();

      const [meResponse, sessionResponse] = await Promise.all([
        fetch("/api/guest/me", {
          cache: "no-store",
          headers,
        }),
        fetch("/api/challenge/session", {
          cache: "no-store",
          headers,
        }),
      ]);

      const meData = await meResponse.json();
      const sessionData = await sessionResponse.json();

      if (!meResponse.ok || !meData.authenticated) {
        throw new Error(
          meData.error || "Не удалось подтвердить доступ участника."
        );
      }

      if (!sessionResponse.ok) {
        throw new Error(sessionData.error || "Не удалось загрузить игру.");
      }

      setParticipant(meData.participant);
      setSession(sessionData.session ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Произошла ошибка загрузки."
      );
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!session || session.status !== "waiting") return;

    const interval = window.setInterval(() => {
      void loadData();
    }, 5000);

    return () => window.clearInterval(interval);
  }, [session, loadData]);

  async function createSession() {
    if (!isHost || creating) return;

    setCreating(true);
    setError("");

    try {
      const response = await fetch("/api/challenge/session", {
        method: "POST",
        headers: getAuthHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось создать игру.");
      }

      setSession(data.session);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка создания игры."
      );
    } finally {
      setCreating(false);
    }
  }

  async function startSession() {
    if (!session) return;

    setStarting(true);
    setError("");

    try {
      const response = await fetch("/api/challenge/session/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ sessionId: session.id }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось начать игру.");
      }

      setSession((current) =>
        current
          ? {
              ...current,
              status: "active",
              current_round: data.session?.current_round ?? 1,
            }
          : current
      );

      router.push("/room/activities/challenge/game");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка запуска игры."
      );
    } finally {
      setStarting(false);
    }
  }

  async function restartSession() {
    if (!session || !isHost || restarting) return;

    const confirmed = window.confirm(
      "Завершить текущую игру и создать новую? Старые ответы и результаты сохранятся, но текущая игра больше не будет доступна."
    );

    if (!confirmed) return;

    setRestarting(true);
    setError("");

    try {
      const response = await fetch("/api/challenge/session/restart", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ sessionId: session.id }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось перезапустить игру.");
      }

      setSession(data.session);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ошибка перезапуска игры."
      );

      await loadData();
    } finally {
      setRestarting(false);
    }
  }

  const backgroundStyle = {
    backgroundImage:
      "linear-gradient(rgba(16, 9, 13, 0.66), rgba(16, 9, 13, 0.82)), url('/images/new-year-bg.png')",
    backgroundAttachment: "fixed" as const,
    backgroundSize: "cover",
    backgroundPosition: "center",
  };

  if (loading) {
    return (
      <main
        className="relative flex min-h-screen items-center justify-center bg-[#10090d] text-white"
        style={backgroundStyle}
      >
        <p className="text-sm tracking-[0.3em] text-amber-200/80">
          ЗАГРУЗКА NEW YEAR CHALLENGE...
        </p>
      </main>
    );
  }

  return (
    <main
      className="relative min-h-screen overflow-hidden bg-[#10090d] px-5 py-10 text-white md:px-10"
      style={backgroundStyle}
    >
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#10090d]/10 via-transparent to-[#10090d]/40" />

      <div className="relative z-10 mx-auto max-w-5xl">
        <button
          onClick={() => router.push("/room/activities")}
          className="mb-12 text-xs tracking-[0.25em] text-white/60 transition hover:text-amber-200"
        >
          ← ВСЕ АКТИВНОСТИ
        </button>

        <header className="mb-12 text-center">
          <p className="mb-5 text-xs tracking-[0.45em] text-amber-200/80">
            NEW YEAR PARTY · 2027
          </p>

          <h1 className="font-serif text-4xl tracking-[0.08em] md:text-6xl">
            NEW YEAR
            <span className="block text-amber-200">CHALLENGE</span>
          </h1>

          <p className="mx-auto mt-6 max-w-xl text-sm leading-7 text-white/70">
            Большая новогодняя битва. Пять раундов, неожиданные вопросы,
            бонусные задания и только один чемпион вечера.
          </p>
        </header>

        {error && (
          <div className="mb-8 rounded-xl border border-red-300/25 bg-red-950/65 px-5 py-4 text-sm text-red-200 backdrop-blur-md">
            {error}
          </div>
        )}

        {!session && (
          <section className="mx-auto max-w-2xl rounded-3xl border border-amber-200/25 bg-[#1b0e15]/80 p-8 text-center shadow-2xl shadow-black/30 backdrop-blur-xl md:p-12">
            <p className="text-xs tracking-[0.3em] text-amber-200/70">
              ИГРА ЕЩЁ НЕ СОЗДАНА
            </p>

            <h2 className="mt-5 font-serif text-2xl text-amber-50">
              Время начать подготовку
            </h2>

            <p className="mx-auto mt-4 max-w-md text-sm leading-7 text-white/65">
              Организатор создаёт игровую комнату. После этого участники
              смогут присоединиться и дождаться общего старта.
            </p>

            {isHost ? (
              <button
                onClick={createSession}
                disabled={creating}
                className="mt-9 rounded-full border border-amber-200/60 bg-amber-200 px-9 py-4 text-xs font-semibold tracking-[0.2em] text-[#21130e] transition hover:bg-amber-100 disabled:opacity-50"
              >
                {creating ? "СОЗДАЁМ..." : "СОЗДАТЬ ИГРУ"}
              </button>
            ) : (
              <p className="mt-9 text-xs tracking-[0.15em] text-white/55">
                ОЖИДАЕМ, ПОКА ОРГАНИЗАТОР СОЗДАСТ ИГРУ
              </p>
            )}
          </section>
        )}

        {session && (
          <section className="mx-auto max-w-2xl rounded-3xl border border-amber-200/25 bg-[#1b0e15]/80 p-8 text-center shadow-2xl shadow-black/30 backdrop-blur-xl md:p-12">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-amber-200/40 bg-amber-200/[0.06] text-2xl text-amber-200">
              {session.status === "waiting"
                ? "✦"
                : session.status === "active"
                  ? "⚡"
                  : "♛"}
            </div>

            <p className="mt-7 text-xs tracking-[0.3em] text-amber-200/70">
              {session.status === "waiting"
                ? "ИГРОВАЯ КОМНАТА СОЗДАНА"
                : session.status === "active"
                  ? "ИГРА УЖЕ НАЧАЛАСЬ"
                  : "ИГРА ЗАВЕРШЕНА"}
            </p>

            <h2 className="mt-5 font-serif text-2xl text-amber-50">
              {session.status === "waiting"
                ? "Все на своих местах?"
                : session.status === "active"
                  ? "Битва началась"
                  : "Новый чемпион определён"}
            </h2>

            <p className="mt-4 text-sm leading-7 text-white/65">
              {session.status === "waiting"
                ? "Игровая комната открыта. Участники могут заходить. Когда все будут готовы, организатор запустит испытание."
                : session.status === "active"
                  ? `Сейчас проходит раунд ${session.current_round}.`
                  : "Спасибо за участие в NEW YEAR CHALLENGE."}
            </p>

            {session.status === "waiting" && isHost && (
              <button
                onClick={startSession}
                disabled={starting || restarting}
                className="mt-9 rounded-full border border-amber-200/60 bg-amber-200 px-9 py-4 text-xs font-semibold tracking-[0.2em] text-[#21130e] transition hover:bg-amber-100 disabled:opacity-50"
              >
                {starting ? "ЗАПУСКАЕМ..." : "НАЧАТЬ ИСПЫТАНИЕ"}
              </button>
            )}

            {session.status === "waiting" && !isHost && (
              <p className="mt-9 text-xs tracking-[0.15em] text-amber-200/70">
                ОЖИДАЕМ СИГНАЛА ОТ ОРГАНИЗАТОРА
              </p>
            )}

            {session.status === "active" && (
              <button
                onClick={() =>
                  router.push("/room/activities/challenge/game")
                }
                className="mt-9 rounded-full border border-amber-200/60 bg-amber-200 px-9 py-4 text-xs font-semibold tracking-[0.2em] text-[#21130e] transition hover:bg-amber-100"
              >
                ПЕРЕЙТИ К ИГРЕ
              </button>
            )}

            {isHost && session.status === "active" && (
              <div className="mt-8 border-t border-white/10 pt-7">
                <p className="mb-4 text-xs leading-6 text-white/50">
                  Можно досрочно завершить текущую игру и подготовить
                  новую. История предыдущей игры сохранится.
                </p>

                <button
                  onClick={restartSession}
                  disabled={restarting || starting}
                  className="rounded-full border border-red-300/40 bg-red-950/50 px-8 py-4 text-xs font-semibold tracking-[0.18em] text-red-200 transition hover:bg-red-900/70 disabled:opacity-50"
                >
                  {restarting
                    ? "ПЕРЕЗАПУСКАЕМ..."
                    : "ЗАВЕРШИТЬ И СОЗДАТЬ НОВУЮ ИГРУ"}
                </button>
              </div>
            )}

            {isHost && session.status === "finished" && (
              <div className="mt-8 border-t border-white/10 pt-7">
                <p className="mb-4 text-xs leading-6 text-white/50">
                  Предыдущая битва завершена. Можно начать новую,
                  сохранив историю результатов.
                </p>

                <button
                  onClick={createSession}
                  disabled={creating}
                  className="rounded-full border border-amber-200/60 bg-amber-200 px-9 py-4 text-xs font-semibold tracking-[0.2em] text-[#21130e] transition hover:bg-amber-100 disabled:opacity-50"
                >
                  {creating ? "СОЗДАЁМ..." : "СОЗДАТЬ НОВУЮ ИГРУ"}
                </button>
              </div>
            )}
          </section>
        )}

        <footer className="mt-16 text-center">
          <p className="text-[10px] tracking-[0.35em] text-white/50">
            ONE NIGHT · ONE CHAMPION · NEW YEAR 2027
          </p>
        </footer>
      </div>
    </main>
  );
}