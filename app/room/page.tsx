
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

function getPointsLabel(points: number) {
  const lastTwo = points % 100;
  const lastOne = points % 10;

  if (lastTwo >= 11 && lastTwo <= 14) {
    return "баллов";
  }

  if (lastOne === 1) {
    return "балл";
  }

  if (lastOne >= 2 && lastOne <= 4) {
    return "балла";
  }

  return "баллов";
}

const modules = [
  {
    title: "Общий чат",
    description: "Общение участников",
    icon: "chat",
    active: true,
    path: "/room/chat",
  },
  {
    title: "Новогодний стол",
    description: "Блюда, аллергии и голосование",
    icon: "table",
    active: true,
    path: "/room/table",
  },
  {
    title: "Общий бюджет",
    description: "Взносы, расходы и статистика",
    icon: "budget",
    active: true,
    path: "/room/finance",
  },
  {
    title: "Задачи",
    description: "Поручения, ответственные и сроки",
    icon: "tasks",
    active: true,
    path: "/room/tasks",
  },
  {
    title: "Музыка",
    description: "Общий плейлист и голосование за треки",
    icon: "music",
    active: true,
    path: "/room/music",
  },
  {
    title: "Активности",
    description: "Идеи, развлечения и новогодние соревнования",
    icon: "activities",
    active: true,
    path: "/room/activities",
  },
];

const podiumPlaces = [
  {
    place: "02",
    height: "h-36",
    accent: "border-white/20",
  },
  {
    place: "01",
    height: "h-48",
    accent: "border-[#d9b66f]/60",
  },
  {
    place: "03",
    height: "h-28",
    accent: "border-[#b77d55]/50",
  },
];

function ModuleIcon({ name }: { name: string }) {
  const commonProps = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6"
      {...commonProps}
      aria-hidden="true"
    >
      {name === "chat" && (
        <>
          <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z" />
          <path d="M8 11h.01M12 11h.01M16 11h.01" />
        </>
      )}

      {name === "table" && (
        <>
          <path d="M12 3v2" />
          <path d="M7 5h10l2 3H5l2-3Z" />
          <path d="M5 8a7 7 0 0 0 14 0" />
          <path d="M12 15v4M9 21h6" />
        </>
      )}

      {name === "budget" && (
        <>
          <rect x="3" y="6" width="18" height="14" rx="2.5" />
          <path d="M3 10h18" />
          <path d="M16 15h2" />
          <path d="M7 6V4.5A1.5 1.5 0 0 1 8.5 3H18" />
        </>
      )}

      {name === "tasks" && (
        <>
          <rect x="5" y="3.5" width="14" height="18" rx="2" />
          <path d="m8 9 1.5 1.5L12 8" />
          <path d="M14 9h2" />
          <path d="m8 15 1.5 1.5L12 14" />
          <path d="M14 15h2" />
        </>
      )}

      {name === "music" && (
        <>
          <path d="M9 18V5l12-2v13" />
          <path d="M9 8l12-2" />
          <ellipse cx="6" cy="18" rx="3" ry="2" />
          <ellipse cx="18" cy="16" rx="3" ry="2" />
        </>
      )}

      {name === "activities" && (
        <>
          <path d="m12 2 2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2Z" />
          <path d="m19 15 1.2 2.8L23 19l-2.8 1.2L19 23l-1.2-2.8L15 19l2.8-1.2L19 15Z" />
        </>
      )}
    </svg>
  );
}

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
        <p className="mb-3 text-center text-[10px] font-medium tracking-[0.45em] text-[#c8aa77] sm:text-xs">
          PRIVATE PARTY
        </p>

        <h1 className="text-center text-4xl font-semibold tracking-wide sm:text-6xl">
          NEW YEAR PARTY
        </h1>

        <p className="mt-4 text-center text-sm tracking-widest text-white/55">
          Начнём новый год вместе!
        </p>

        {/* ПРИВЕТСТВИЕ УЧАСТНИКА */}
        <section className="relative mx-auto mt-14 max-w-3xl overflow-hidden rounded-3xl border border-[#c8aa77]/30 bg-gradient-to-b from-[#30202a]/90 via-[#24151d]/85 to-[#170e13]/90 px-6 py-10 text-center shadow-2xl shadow-black/40 backdrop-blur-xl sm:px-12 sm:py-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-0 h-56 w-56 -translate-x-1/2 rounded-full bg-[#d6ad5b]/10 blur-[80px]"
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-3 rounded-[1.25rem] border border-[#c8aa77]/10"
          />

          <div className="relative flex flex-col items-center gap-5">
            <p className="text-[10px] font-medium tracking-[0.4em] text-[#c8aa77] sm:text-xs">
              РАДЫ ТЕБЯ ВИДЕТЬ!
            </p>

            <h2 className="max-w-full break-words font-serif text-4xl font-medium leading-tight text-[#fff0d0] drop-shadow-[0_2px_18px_rgba(214,173,91,0.18)] sm:text-5xl">
              {participant.nickname}
            </h2>

            <p className="text-sm leading-6 text-white/55">
              Ты в общей комнате
            </p>

            <p className="text-xs font-medium tracking-[0.22em] text-[#c8aa77]">
              NEW YEAR PARTY
            </p>
          </div>
        </section>

        {/* ОСНОВНЫЕ РАЗДЕЛЫ */}
        <section className="mt-10 sm:mt-12">
          <div className="mb-5 text-center">
            <p className="text-[10px] font-medium tracking-[0.35em] text-[#c8aa77]/70">
              ПРОСТРАНСТВО ВЕЧЕРИНКИ
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {modules.map((item, index) => (
              <button
                key={item.title}
                type="button"
                disabled={!item.active}
                onClick={() => router.push(item.path)}
                className={`group relative min-h-[164px] overflow-hidden rounded-2xl border p-5 text-left shadow-lg shadow-black/10 backdrop-blur-xl transition-all duration-300 sm:p-6 ${
                  item.active
                    ? "cursor-pointer border-[#c8aa77]/25 bg-gradient-to-br from-[#38232c]/95 via-[#281820]/95 to-[#1b1017]/95 hover:-translate-y-1 hover:border-[#d9b66f]/65 hover:shadow-[0_14px_40px_rgba(0,0,0,0.3)] active:translate-y-0 active:scale-[0.99]"
                    : "cursor-not-allowed border-[#c8aa77]/10 bg-[#24151d]/60 opacity-50"
                }`}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-12 -top-14 h-36 w-36 rounded-full bg-[#d9b66f]/[0.06] blur-3xl transition-all duration-500 group-hover:bg-[#d9b66f]/[0.13]"
                />

                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#c8aa77]/25 bg-[#c8aa77]/[0.08] text-[#d9b66f] shadow-inner shadow-[#c8aa77]/[0.04] transition-all duration-300 group-hover:border-[#d9b66f]/45 group-hover:bg-[#c8aa77]/[0.13]">
                      <ModuleIcon name={item.icon} />
                    </div>

                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.07] text-white/30 transition-all duration-300 group-hover:border-[#c8aa77]/40 group-hover:text-[#e4c995]">
                      <svg
                        viewBox="0 0 24 24"
                        className="h-4 w-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </span>
                  </div>

                  <div className="mt-6">
                    <h3 className="text-lg font-medium tracking-wide text-[#f1dfbd] transition-colors duration-300 group-hover:text-[#ffe9bd]">
                      {item.title}
                    </h3>

                    <p className="mt-2 text-xs leading-5 text-white/45 transition-colors duration-300 group-hover:text-white/65">
                      {item.description}
                    </p>
                  </div>

                  <div className="pointer-events-none absolute bottom-0 left-0 h-px w-0 bg-gradient-to-r from-transparent via-[#d9b66f]/70 to-transparent transition-all duration-500 group-hover:w-full" />
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* НОВОГОДНИЙ ПЬЕДЕСТАЛ */}
        <section className="mt-12 overflow-hidden rounded-3xl border border-[#c8aa77]/30 bg-[#1d1119]/80 px-5 pb-8 pt-8 shadow-2xl backdrop-blur-md sm:px-10">
          <div className="text-center">
            <h2 className="text-2xl font-semibold tracking-[0.12em] text-[#e4c995] sm:text-3xl">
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

                  {winner && (
                    <>
                      <p className="mb-1 max-w-full truncate text-center text-xs font-medium text-[#e4c995] sm:text-sm">
                        {winner.nickname}
                      </p>
                      <p className="mb-2 text-[10px] text-white/45">
                        {winner.total_points} {getPointsLabel(winner.total_points)}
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
                  {winners[0].nickname} — АБСОЛЮТНЫЙ ЧЕМПИОН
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
