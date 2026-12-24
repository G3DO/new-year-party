
"use client";

import DishesSection from "./dishes-section";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Participant = {
  id: string;
  nickname: string;
  avatar_url: string | null;
};

type Preference = {
  id: string;
  participant_id: string;
  allergies: string[];
  intolerances: string[];
  dietary_choices: string[];
  avoided_foods: string[];
  notes: string;
  participants: Participant | Participant[] | null;
};

const categories = [
  {
    key: "allergies",
    title: "Аллергии",
    placeholder: "Например: орехи, арахис, мёд",
  },
  {
    key: "intolerances",
    title: "Непереносимости",
    placeholder: "Например: лактоза, глютен",
  },
  {
    key: "dietary_choices",
    title: "Особенности питания",
    placeholder: "Например: вегетарианство, пост",
  },
  {
    key: "avoided_foods",
    title: "Не ем / не люблю",
    placeholder: "Например: грибы, рыба",
  },
] as const;

type CategoryKey = (typeof categories)[number]["key"];

type FormData = Record<CategoryKey, string[]> & {
  notes: string;
};

const emptyForm: FormData = {
  allergies: [],
  intolerances: [],
  dietary_choices: [],
  avoided_foods: [],
  notes: "",
};

export default function TablePage() {
  const router = useRouter();

  const [preferences, setPreferences] = useState<Preference[]>([]);
  const [participantId, setParticipantId] = useState("");
  const [form, setForm] = useState<FormData>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const getHeaders = useCallback((): HeadersInit => {
    const token = sessionStorage.getItem("guest_session_token");

    return token ? { "x-guest-session": token } : {};
  }, []);

  const loadData = useCallback(async () => {
    try {
      const meResponse = await fetch("/api/guest/me", {
        cache: "no-store",
        headers: getHeaders(),
      });

      if (meResponse.status === 401) {
        sessionStorage.removeItem("guest_session_token");
        router.replace("/invite");
        return;
      }

      if (!meResponse.ok) {
        throw new Error("Не удалось проверить доступ");
      }

      const meData = await meResponse.json();
      const currentId = meData.participant.id;

      setParticipantId(currentId);

      const response = await fetch("/api/dietary-preferences", {
        cache: "no-store",
        headers: getHeaders(),
      });

      if (!response.ok) {
        throw new Error("Не удалось загрузить предпочтения");
      }

      const data = await response.json();
      const items: Preference[] = data.preferences || [];

      setPreferences(items);

      const mine = items.find(
        (item) => item.participant_id === currentId
      );

      if (mine) {
        setForm({
          allergies: mine.allergies || [],
          intolerances: mine.intolerances || [],
          dietary_choices: mine.dietary_choices || [],
          avoided_foods: mine.avoided_foods || [],
          notes: mine.notes || "",
        });
      }
    } catch (err) {
      console.error(err);
      setError("Не удалось загрузить данные. Попробуй обновить страницу.");
    } finally {
      setLoading(false);
    }
  }, [getHeaders, router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function updateList(key: CategoryKey, value: string) {
    const items = value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    setForm((previous) => ({
      ...previous,
      [key]: items,
    }));
  }

  async function savePreferences() {
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/dietary-preferences", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...getHeaders(),
        },
        body: JSON.stringify(form),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось сохранить данные");
      }

      setSuccess("Предпочтения успешно сохранены");
      setEditing(false);

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ошибка сохранения"
      );
    } finally {
      setSaving(false);
    }
  }

  function participantName(item: Preference) {
    const value = item.participants;

    if (Array.isArray(value)) {
      return value[0]?.nickname || "Участник";
    }

    return value?.nickname || "Участник";
  }

  function renderList(title: string, values: string[]) {
    if (!values?.length) return null;

    return (
      <div>
        <p className="text-xs uppercase tracking-wider text-[#c8aa77]/70">
          {title}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {values.map((value, index) => (
            <span
              key={`${value}-${index}`}
              className="rounded-full border border-[#c8aa77]/20 bg-[#4a2d37]/60 px-3 py-1 text-sm text-white/85"
            >
              {value}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#10090d] text-[#c8aa77]">
        Загружаем новогодний стол...
      </main>
    );
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#10090d] bg-[url('/images/new-year-bg.png')] bg-cover bg-center bg-fixed px-4 py-8 text-white sm:px-6">
      <div className="pointer-events-none fixed inset-0 bg-[#10090d]/65" />
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,#54233355,transparent_65%)]" />

      <div className="relative mx-auto max-w-4xl">
        <button
          onClick={() => router.push("/room")}
          className="mb-8 rounded-xl border border-[#c8aa77]/30 bg-[#24151d]/70 px-4 py-2 text-sm text-[#e4c995] transition hover:bg-[#39232b]"
        >
          ← Назад в комнату
        </button>

        <p className="text-center text-xs tracking-[0.4em] text-[#c8aa77]">
          NEW YEAR PARTY · 2027
        </p>

        <h1 className="mt-3 text-center text-4xl font-semibold text-[#e4c995] sm:text-5xl">
          Новогодний стол
        </h1>

        <p className="mt-4 text-center text-sm text-white/55">
          Собираем праздничный стол вместе.
        </p>

        <div className="mt-8 rounded-2xl border border-[#c8aa77]/30 bg-[#24151d]/75 p-5 text-sm leading-relaxed text-white/65 backdrop-blur-md">
          Здесь каждый участник может указать свои пищевые особенности.
          Информация доступна всем участникам вечеринки, чтобы учитывать
          её при выборе блюд.
          <p className="mt-3 text-xs text-[#e4c995]/80">
            Важно: отсутствие указанной аллергии не гарантирует безопасность
            блюда. Всегда проверяйте состав и возможное перекрёстное загрязнение.
          </p>
        </div>

        <DishesSection />

        {/* Декоративный переход к личным предпочтениям */}
        <div className="my-14 flex items-center gap-4">
          <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#c8aa77]/50" />

          <div className="flex flex-col items-center gap-1">
            <span className="text-[9px] tracking-[0.4em] text-[#c8aa77]/55">
              PERSONAL DETAILS
            </span>
            <span className="text-sm text-[#c8aa77]/80">✦</span>
          </div>

          <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#c8aa77]/50" />
        </div>

        <section className="mt-0 rounded-3xl border border-[#c8aa77]/30 bg-[#24151d]/80 p-6 shadow-2xl backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-medium text-[#e4c995]">
                Мои предпочтения
              </h2>
              <p className="mt-1 text-xs text-white/40">
                {preferences.some(
                  (item) => item.participant_id === participantId
                )
                  ? "Данные уже сохранены"
                  : "Пока ничего не указано"}
              </p>
            </div>

            {!editing && (
              <button
                onClick={() => {
                  setError("");
                  setSuccess("");
                  setEditing(true);
                }}
                className="rounded-xl border border-[#c8aa77]/50 px-4 py-2 text-sm text-[#e4c995] hover:bg-[#4a2d37]"
              >
                Редактировать
              </button>
            )}
          </div>

          {editing ? (
            <div className="mt-6 space-y-5">
              {categories.map((category) => (
                <div key={category.key}>
                  <label className="mb-2 block text-sm text-[#e4c995]">
                    {category.title}
                  </label>
                  <input
                    value={form[category.key].join(", ")}
                    onChange={(event) =>
                      updateList(category.key, event.target.value)
                    }
                    placeholder={category.placeholder}
                    className="w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#c8aa77]/70"
                  />
                  <p className="mt-1 text-xs text-white/30">
                    Перечисляй через запятую
                  </p>
                </div>
              ))}

              <div>
                <label className="mb-2 block text-sm text-[#e4c995]">
                  Дополнительный комментарий
                </label>
                <textarea
                  value={form.notes}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      notes: event.target.value,
                    }))
                  }
                  maxLength={500}
                  rows={3}
                  placeholder="Например: важно избегать следов орехов..."
                  className="w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#c8aa77]/70"
                />
                <p className="mt-1 text-right text-xs text-white/30">
                  {form.notes.length}/500
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  onClick={savePreferences}
                  disabled={saving}
                  className="rounded-xl bg-[#b99a68] px-5 py-3 text-sm font-medium text-[#1b1015] transition hover:bg-[#d3b77f] disabled:opacity-50"
                >
                  {saving ? "Сохраняем..." : "Сохранить"}
                </button>

                <button
                  onClick={() => {
                    setEditing(false);
                    setError("");
                  }}
                  disabled={saving}
                  className="rounded-xl border border-white/15 px-5 py-3 text-sm text-white/65 hover:bg-white/5"
                >
                  Отмена
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-6 space-y-5">
              {(() => {
                const mine = preferences.find(
                  (item) => item.participant_id === participantId
                );

                if (!mine) {
                  return (
                    <p className="text-sm text-white/40">
                      Добавь информацию, чтобы остальные участники могли
                      учитывать твои предпочтения.
                    </p>
                  );
                }

                return (
                  <>
                    {renderList("Аллергии", mine.allergies)}
                    {renderList("Непереносимости", mine.intolerances)}
                    {renderList("Особенности питания", mine.dietary_choices)}
                    {renderList("Не ем / не люблю", mine.avoided_foods)}
                    {mine.notes && (
                      <p className="rounded-xl bg-[#10090d]/50 p-4 text-sm text-white/65">
                        {mine.notes}
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </section>

        <section className="mt-8">
          <h2 className="text-center text-2xl font-medium text-[#e4c995]">
            Предпочтения участников
          </h2>
          <p className="mt-2 text-center text-xs text-white/40">
            Общая информация для подготовки праздничного стола
          </p>

          <div className="mt-5 space-y-4">
            {preferences.length === 0 ? (
              <div className="rounded-2xl border border-[#c8aa77]/20 bg-[#24151d]/70 p-6 text-center text-sm text-white/45 backdrop-blur-md">
                Пока никто не добавил свои предпочтения.
              </div>
            ) : (
              preferences.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-[#c8aa77]/20 bg-[#24151d]/75 p-5 backdrop-blur-md"
                >
                  <h3 className="mb-4 text-lg text-[#e4c995]">
                    {participantName(item)}
                  </h3>

                  <div className="space-y-4">
                    {renderList("Аллергии", item.allergies)}
                    {renderList("Непереносимости", item.intolerances)}
                    {renderList("Особенности питания", item.dietary_choices)}
                    {renderList("Не ест / не любит", item.avoided_foods)}

                    {item.notes && (
                      <p className="rounded-xl bg-[#10090d]/50 p-3 text-sm text-white/65">
                        {item.notes}
                      </p>
                    )}

                    {!item.allergies?.length &&
                      !item.intolerances?.length &&
                      !item.dietary_choices?.length &&
                      !item.avoided_foods?.length &&
                      !item.notes && (
                        <p className="text-sm text-white/35">
                          Участник пока не указал предпочтения.
                        </p>
                      )}
                  </div>
                </article>
              ))
            )}
          </div>
        </section>

        {error && (
          <p className="mt-5 rounded-xl border border-red-400/20 bg-red-950/40 p-3 text-center text-sm text-red-200">
            {error}
          </p>
        )}

        {success && (
          <p className="mt-5 rounded-xl border border-green-400/20 bg-green-950/30 p-3 text-center text-sm text-green-200">
            {success}
          </p>
        )}

        <p className="mt-10 text-center text-xs text-white/30">
          NEW YEAR PARTY · 2027
        </p>
      </div>
    </main>
  );
}
