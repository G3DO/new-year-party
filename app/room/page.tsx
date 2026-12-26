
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

type Winner = {
  participant_id: string;
  nickname: string;
  avatar_url: string | null;
  total_points: number;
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
    description: "Идеи, развлечения и новогодние соревнования",
    active: true,
    path: "/room/activities",
  },
];

const podiumPlaces = [
  {
    place: "02",
    title: "ВТОРОЕ МЕСТО",
    height: "h-36",
    accent: "border-white/20",
  },
  {
    place: "01",
    title: "ЧЕМПИОН",
    height: "h-48",
    accent: "border-[#d9b66f]/60",
  },
  {
    place: "03",
    title: "ТРЕТЬЕ МЕСТО",
    height: "h-28",
    accent: "border-[#b77d55]/50",
  },
];

export default function RoomPage() {
  const router = useRouter();

  const [participant, setParticipant] = useState<Participant | null>(null);
  const [loading, setLoading] = useState(true);
  const [winners, setWinners] = useState<Winner[]>([]);
  const [challengeFinished, setChallengeFinished] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function checkAccess() {
      try {
        const sessionToken = sessionStorage.getItem("guest_session_token");

        const headers: HeadersInit = sessionToken
          ? { "x-guest-session": sessionToken }
          : {};

        const response = await fetch("/api/guest/me", {
          cache: "no-store",
          headers,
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

        if (!data.participant) {
          throw new Error("Не удалось получить данные участника");
        }

        if (!isMounted) return;

        setParticipant(data.participant);

        // Фиксируем первый вход участника в общую комнату.
        try {
          const presenceResponse = await fetch("/api/room/presence", {
            method: "POST",
            cache: "no-store",
            headers,
          });

          if (!presenceResponse.ok) {
            const presenceData = await presenceResponse.json().catch(() => ({}));

            console.error(
              "ROOM PRESENCE ERROR:",
              presenceData.error || "Не удалось зафиксировать присутствие"
            );
          }
        } catch (presenceError) {
          console.error("ROOM PRESENCE REQUEST ERROR:", presenceError);
        }
      } catch (error) {
        console.error(error);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    async function loadHallOfFame() {
      try {
        const sessionToken = sessionStorage.getItem("guest_session_token");

        const response = await fetch("/api/challenge/hall-of-fame", {
          cache: "no-store",
          headers: sessionToken
            ? { "x-guest-session": sessionToken }
            : {},
        });

        if (!response.ok) {
          return;
        }

        const data = await response.json();

        if (isMounted) {
          setChallengeFinished(data.finished === true);
          setWinners(data.finished ? data.winners || [] : []);
        }
      } catch (error) {
        console.error("HALL OF FAME LOAD ERROR:", error);
      }
    }

    checkAccess();
    loadHallOfFame();

    const interval = setInterval(loadHallOfFame, 10000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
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

  const podiumWinners = [
    winners[1],
    winners[0],
    winners[2],
  ];

  return (
    <main
      className="relative min-h-screen overflow-hidden bg-[#10090d] bg-cover bg-center bg-fixed px-5 py-10 text-white"
      style={{ backgroundImage: "url('/images/new-year-bg.png')" }}
    >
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

        {/* НОВОГОДНИЙ ПЬЕДЕСТАЛ */}
        <section className="mt-12 overflow-hidden rounded-3xl border border-[#c8aa77]/30 bg-[#1d1119]/80 px-5 pb-8 pt-8 shadow-2xl backdrop-blur-md sm:px-10">
          <div className="text-center">
            <p className="text-[10px] tracking-[0.35em] text-[#c8aa77]/70">
              ЭТА НОЧЬ ВОЙДЁТ В ИСТОРИЮ
            </p>

            <h2 className="mt-3 text-2xl font-semibold tracking-[0.12em] text-[#e4c995] sm:text-3xl">
              ЗАЛ СЛАВЫ
            </h2>

            <p className="mt-3 text-xs tracking-wider text-white/40">
              {challengeFinished
                ? "ИТОГИ NEW YEAR CHALLENGE"
                : "Здесь появятся имена победителей нашей новогодней ночи"}
            </p>
          </div>

          <div className="mt-7 text-center">
            <div className="text-5xl text-[#d9b66f] drop-shadow-[0_0_18px_rgba(217,182,111,0.35)]">
              ♛
            </div>
            <p className="mt-2 text-[10px] tracking-[0.35em] text-[#c8aa77]">
              NEW YEAR 2027
            </p>
          </div>

          <div className="mx-auto mt-8 grid max-w-3xl grid-cols-3 items-end gap-2 sm:gap-5">
            {podiumPlaces.map((item, index) => {
              const winner = challengeFinished
                ? podiumWinners[index]
                : null;

              return (
                <div
                  key={item.place}
                  className="flex min-w-0 flex-col items-center"
                >
                  <div
                    className={`mb-3 flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border ${item.accent} bg-[#2c1b24]/80 shadow-[0_0_25px_rgba(217,182,111,0.08)] sm:h-20 sm:w-20`}
                  >
                    {winner?.avatar_url ? (
                      <img
                        src={winner.avatar_url}
                        alt={winner.nickname}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-2xl text-[#c8aa77]/60 sm:text-3xl">
                        {winner ? winner.nickname.charAt(0).toUpperCase() : "?"}
                      </span>
                    )}
                  </div>

                  <p className="mb-2 text-center text-[9px] tracking-wider text-white/45 sm:text-[10px]">
                    {item.title}
                  </p>

                  {winner && (
                    <>
                      <p className="mb-1 max-w-full truncate text-center text-xs font-medium text-[#e4c995] sm:text-sm">
                        {winner.nickname}
                      </p>
                      <p className="mb-2 text-[10px] text-white/45">
                        {winner.total_points} ОЧКОВ
                      </p>
                    </>
                  )}

                  <div
                    className={`flex w-full ${item.height} items-center justify-center rounded-t-xl border border-b-0 ${item.accent} bg-gradient-to-b from-[#69404a]/80 to-[#24151d]/95`}
                  >
                    <span className="text-3xl font-semibold text-[#e4c995]/80 sm:text-4xl">
                      {item.place}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 text-center">
            {challengeFinished && winners.length > 0 ? (
              <>
                <p className="text-sm font-medium tracking-widest text-[#e4c995]">
                  {winners[0].nickname} — ЧЕМПИОН NEW YEAR 2027
                </p>
                <p className="mt-2 text-[10px] tracking-[0.2em] text-white/35">
                  ПОБЕДИТЕЛЬ НАВСЕГДА ВОЙДЁТ В ИСТОРИЮ ЭТОЙ НОЧИ
                </p>
              </>
            ) : (
              <p className="text-[10px] tracking-[0.2em] text-white/30">
                ЗДЕСЬ БУДЕТ ИМЯ ПОБЕДИТЕЛЯ
              </p>
            )}
          </div>
        </section>

        <p className="mt-14 text-center text-xs tracking-widest text-white/30">
          31 ДЕКАБРЯ 2026 · 2027
        </p>
      </div>
    </main>
  );
}
