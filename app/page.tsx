
"use client";

import { useEffect, useState } from "react";

export default function Home() {
  const [entered, setEntered] = useState(false);
  const [entryMode, setEntryMode] = useState<"choice" | "invite" | "code">("choice");
  const [inviteValue, setInviteValue] = useState("");
  const [codeValue, setCodeValue] = useState("");
  const [inviteError, setInviteError] = useState("");

  const [time, setTime] = useState({
    days: "00",
    hours: "00",
    minutes: "00",
    seconds: "00",
  });

  useEffect(() => {
    const target = new Date("2027-01-01T00:00:00+03:00").getTime();

    let timer: ReturnType<typeof setTimeout>;

    const update = () => {
      const diff = Math.max(0, target - Date.now());

      setTime({
        days: String(Math.floor(diff / 86400000)),
        hours: String(Math.floor((diff / 3600000) % 24)).padStart(2, "0"),
        minutes: String(Math.floor((diff / 60000) % 60)).padStart(2, "0"),
        seconds: String(Math.floor((diff / 1000) % 60)).padStart(2, "0"),
      });

      if (diff > 0) {
        // Синхронизируем обновление с началом следующей секунды.
        const delay = 1000 - (Date.now() % 1000);
        timer = setTimeout(update, delay);
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        update();
      }
    };

    update();

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const units = [
    { label: "ДНЕЙ", value: time.days },
    { label: "ЧАСОВ", value: time.hours },
    { label: "МИНУТ", value: time.minutes },
    { label: "СЕКУНД", value: time.seconds },
  ];

  function continueWithInvitation() {
    const value = inviteValue.trim();

    if (!value) {
      setInviteError("Сначала вставь ссылку-приглашение.");
      return;
    }

    try {
      let invitationToken = "";

      if (
        /^https?:\/\//i.test(value) ||
        value.startsWith("/") ||
        value.includes("?")
      ) {
        const parsedUrl = new URL(value, window.location.origin);
        invitationToken = parsedUrl.searchParams.get("token") || "";
      } else {
        invitationToken = value;
      }

      if (!invitationToken) {
        setInviteError("В ссылке не найден токен приглашения. Проверь ссылку.");
        return;
      }

      window.location.assign(
        `/invite?token=${encodeURIComponent(invitationToken)}`
      );
    } catch {
      setInviteError("Не удалось прочитать ссылку. Проверь её и попробуй ещё раз.");
    }
  }

  return (
    <main className="relative flex min-h-screen min-h-[100svh] flex-col overflow-hidden bg-[#100609] text-white selection:bg-[#c5a16b]/40">
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{
          backgroundImage: "url('/images/new-year-bg.png')",
        }}
      />

      <div className="absolute inset-0 bg-[#100609]/55" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#100609]/65 via-[#100609]/35 to-[#100609]/20" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/80" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_10%,#10060955_100%)]" />

      <header className="relative z-10 mx-auto flex w-full max-w-[1500px] items-center justify-between px-5 py-6 sm:px-10 sm:py-8 lg:px-16">
        <div className="text-[9px] tracking-[0.25em] text-[#e2c18a] sm:text-[11px] sm:tracking-[0.32em]">
          PRIVATE PARTY · 2027
        </div>

        <div className="hidden font-serif text-lg tracking-[0.12em] text-[#e7d2af] md:block">
          NEW YEAR PARTY
        </div>

        <div className="rounded-full border border-[#d6b77d]/50 bg-black/20 px-3 py-2 text-[8px] tracking-[0.18em] text-[#ead4ad] backdrop-blur-md sm:px-5 sm:text-[9px]">
          INVITATION ONLY
        </div>
      </header>

      <section className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-5 pb-10 pt-5 text-center sm:px-8 sm:pt-0">
        <div className="mb-6 flex items-center gap-4 sm:mb-8">
          <div className="h-px w-8 bg-[#c6a267]/70 sm:w-12" />
          <p className="text-[9px] tracking-[0.28em] text-[#e1c18b] sm:text-[10px] sm:tracking-[0.4em]">
            THE NIGHT WE WILL REMEMBER
          </p>
          <div className="h-px w-8 bg-[#c6a267]/70 sm:w-12" />
        </div>

        <h1 className="font-serif text-[clamp(3.2rem,10vw,7.5rem)] leading-[0.88] tracking-[-0.045em] text-[#fff8ed] drop-shadow-[0_5px_30px_rgba(0,0,0,0.5)]">
          NEW YEAR
          <span className="mt-3 block bg-gradient-to-b from-[#f7dfb0] via-[#d8b477] to-[#a9824c] bg-clip-text text-transparent">
            PARTY
          </span>
        </h1>

        <div className="my-7 h-px w-24 bg-gradient-to-r from-transparent via-[#d5b477] to-transparent sm:my-9 sm:w-32" />

        <p className="font-serif text-xl italic text-[#f4e3ca] sm:text-2xl md:text-3xl">
          Начнём новый год вместе.
        </p>

        <p className="mt-5 max-w-md text-[13px] leading-7 text-[#f0e5d6]/90 sm:text-sm sm:leading-8">
          Добро пожаловать на NEW YEAR PARTY!
          Впереди новые знакомства, яркие эмоции
          и незабываемая новогодняя ночь.
          <span className="mt-1 block">Давайте создадим её вместе!</span>
        </p>

        {!entered ? (
          <button
            onClick={() => {
              setEntered(true);
              setEntryMode("choice");
            }}
            className="group mt-9 flex min-h-[54px] items-center justify-center gap-4 border border-[#dfbd7d]/80 bg-[#160b0dcc] px-8 py-4 text-[10px] tracking-[0.2em] text-[#f4dfb8] shadow-lg backdrop-blur-xl transition duration-300 hover:bg-[#8c6338]/30 sm:px-12 sm:text-xs"
          >
            ВОЙТИ НА ВЕЧЕРИНКУ <span>→</span>
          </button>
        ) : (
          <div className="mt-9 w-full max-w-sm border border-[#c6a267]/50 bg-[#160b0de8] p-6 shadow-2xl backdrop-blur-xl sm:p-8">
            {entryMode === "choice" && (
              <>
                <p className="mb-6 text-[10px] tracking-[0.22em] text-[#dfba78]">
                  ВЫБЕРИ СПОСОБ ВХОДА
                </p>

                <button
                  onClick={() => setEntryMode("invite")}
                  className="mb-3 min-h-[52px] w-full border border-[#c6a267]/50 px-4 py-3 text-sm text-[#f1dfc2] transition hover:bg-[#a77b45]/20"
                >
                  У меня есть приглашение
                </button>

                <button
                  onClick={() => setEntryMode("code")}
                  className="min-h-[52px] w-full border border-[#c6a267]/50 px-4 py-3 text-sm text-[#f1dfc2] transition hover:bg-[#a77b45]/20"
                >
                  Войти по коду
                </button>
              </>
            )}

            {entryMode === "invite" && (
              <>
                <p className="mb-3 font-serif text-xl text-[#f1dfc2]">
                  Персональное приглашение
                </p>

                <p className="mb-6 text-xs leading-6 text-[#cbb89e]">
                  Вставь ссылку на своё приглашение, чтобы продолжить.
                </p>

                <input
                  value={inviteValue}
                  onChange={(e) => {
                    setInviteValue(e.target.value);
                    setInviteError("");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") continueWithInvitation();
                  }}
                  placeholder="Ссылка-приглашение"
                  className="mb-4 min-h-[50px] w-full border border-[#c6a267]/50 bg-black/30 px-4 text-sm text-white outline-none placeholder:text-[#9d8b76] focus:border-[#e1c18b]"
                />

                {inviteError && (
                  <p className="mb-4 text-left text-xs leading-5 text-red-300">
                    {inviteError}
                  </p>
                )}

                <button
                  type="button"
                  onClick={continueWithInvitation}
                  disabled={!inviteValue.trim()}
                  className="min-h-[50px] w-full border border-[#c6a267] text-xs tracking-[0.15em] text-[#f1dfc2] transition hover:bg-[#a77b45]/20 disabled:opacity-40"
                >
                  ПРОДОЛЖИТЬ →
                </button>
              </>
            )}

            {entryMode === "code" && (
              <>
                <p className="mb-3 font-serif text-xl text-[#f1dfc2]">
                  Вход по коду
                </p>

                <p className="mb-6 text-xs leading-6 text-[#cbb89e]">
                  Введи код вечеринки, который тебе сообщил организатор.
                </p>

                <input
                  value={codeValue}
                  onChange={(e) => setCodeValue(e.target.value)}
                  placeholder="КОД ВЕЧЕРИНКИ"
                  className="mb-4 min-h-[50px] w-full border border-[#c6a267]/50 bg-black/30 px-4 text-center text-sm tracking-[0.2em] text-white outline-none placeholder:text-[#9d8b76] focus:border-[#e1c18b]"
                />

                <button
                  disabled={!codeValue.trim()}
                  className="min-h-[50px] w-full border border-[#c6a267] text-xs tracking-[0.15em] text-[#f1dfc2] transition hover:bg-[#a77b45]/20 disabled:opacity-40"
                >
                  ПРОДОЛЖИТЬ →
                </button>
              </>
            )}

            <button
              onClick={() => {
                if (entryMode !== "choice") {
                  setEntryMode("choice");
                  setInviteError("");
                } else {
                  setEntered(false);
                }
              }}
              className="mt-6 block w-full text-center text-[10px] tracking-[0.18em] text-[#cbb89e] transition hover:text-white"
            >
              ← НАЗАД
            </button>
          </div>
        )}

        <div className="mt-14 w-full max-w-xl sm:mt-16">
          <div className="mb-6 flex items-center gap-4">
            <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#c6a267]/60" />
            <p className="whitespace-nowrap text-[9px] tracking-[0.25em] text-[#e0c18a] sm:text-[10px] sm:tracking-[0.3em]">
              ДО НОВОГО ГОДА
            </p>
            <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#c6a267]/60" />
          </div>

          <div className="grid grid-cols-4">
            {units.map((unit, index) => (
              <div
                key={unit.label}
                className={index !== 0 ? "border-l border-[#d2b37d]/30" : ""}
              >
                <div className="font-serif text-3xl tabular-nums text-[#f0d39a] drop-shadow-[0_0_15px_rgba(230,190,120,0.2)] sm:text-5xl">
                  {unit.value}
                </div>
                <div className="mt-2 text-[8px] tracking-[0.16em] text-[#e1cba9] sm:text-[9px] sm:tracking-[0.22em]">
                  {unit.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="relative z-10 px-4 pb-5 text-center text-[8px] tracking-[0.22em] text-[#d3b98e]/80 sm:pb-7 sm:text-[9px] sm:tracking-[0.3em]">
        NEW YEAR PARTY · 31 DECEMBER 2026
      </footer>
    </main>
  );
}
