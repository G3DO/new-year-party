
"use client";

import { useRouter } from "next/navigation";

const sections = [
  {
    number: "01",
    title: "БАНК ИДЕЙ",
    description:
      "Предлагай безумные идеи, изучай предложения друзей и голосуй за то, что хочется воплотить.",
    status: "ОТКРЫТО ДЛЯ ВСЕХ",
    path: "/room/activities/ideas",
    active: true,
  },
  {
    number: "02",
    title: "ГОТОВЫЕ АКТИВНОСТИ",
    description:
      "Здесь собраны активности, которые мы выбрали для нашей новогодней ночи.",
    status: "ОТКРЫТО ДЛЯ ВСЕХ",
    path: "/room/activities/ready",
    active: true,
  },
  {
    number: "03",
    title: "NEW YEAR CHALLENGE",
    description:
      "Большая новогодняя битва знаний, музыки, кино и неожиданных вопросов. Проверь, кто станет чемпионом вечера.",
    status: "УЖЕ ДОСТУПНО",
    path: "/room/activities/challenge",
    active: true,
  },
];

export default function ActivitiesPage() {
  const router = useRouter();

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#10090d] bg-[url('/images/new-year-bg.png')] bg-cover bg-center bg-fixed px-5 py-10 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[#10090d]/65" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,#54233366,transparent_65%)]" />

      <div className="relative mx-auto max-w-6xl">
        <button
          type="button"
          onClick={() => router.push("/room")}
          className="mb-12 text-xs tracking-[0.2em] text-[#c8aa77]/70 transition hover:text-[#e4c995]"
        >
          ← ВЕРНУТЬСЯ В КОМНАТУ
        </button>

        <div className="text-center">
          <p className="mb-4 text-xs tracking-[0.5em] text-[#c8aa77]">
            THE NIGHT IS YOURS
          </p>

          <h1 className="text-4xl font-semibold tracking-[0.12em] sm:text-6xl">
            ACTIVITIES
          </h1>

          <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-white/50">
            Вечер, который запомнится. Придумывай, участвуй,
            соревнуйся и создавай собственную историю этой ночи.
          </p>
        </div>

        <div className="mt-16 grid grid-cols-1 gap-5 lg:grid-cols-3">
          {sections.map((section) => (
            <button
              key={section.number}
              type="button"
              disabled={!section.active}
              onClick={() => router.push(section.path)}
              className={`group relative flex min-h-[310px] flex-col overflow-hidden rounded-3xl border p-7 text-left backdrop-blur-md transition duration-300 ${
                section.active
                  ? "border-[#c8aa77]/40 bg-[#24151d]/85 hover:-translate-y-1 hover:border-[#e4c995]/80 hover:bg-[#39232b]/90"
                  : "cursor-not-allowed border-[#c8aa77]/15 bg-[#24151d]/55 opacity-65"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs tracking-[0.3em] text-[#c8aa77]/50">
                  {section.number} / 03
                </span>

                <span className="rounded-full border border-[#c8aa77]/25 px-3 py-1 text-[9px] tracking-[0.15em] text-[#c8aa77]/70">
                  {section.status}
                </span>
              </div>

              <div className="mt-14">
                <h2 className="text-xl font-medium tracking-wide text-[#e4c995]">
                  {section.title}
                </h2>

                <p className="mt-4 text-sm leading-7 text-white/45">
                  {section.description}
                </p>
              </div>

              <div className="mt-auto flex items-center justify-between pt-8">
                <span className="text-[10px] tracking-[0.25em] text-[#c8aa77]/60">
                  {section.active ? "ПЕРЕЙТИ В РАЗДЕЛ" : "БУДЕТ ДОБАВЛЕНО"}
                </span>

                <span className="text-lg text-[#c8aa77]/70 transition group-hover:translate-x-1">
                  →
                </span>
              </div>
            </button>
          ))}
        </div>

        <p className="mt-16 text-center text-[10px] tracking-[0.4em] text-white/25">
          NEW YEAR PARTY · 2027
        </p>
      </div>
    </main>
  );
}
