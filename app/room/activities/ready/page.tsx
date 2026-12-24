
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type ActivityStatus = "planned" | "in_progress" | "completed";

type Activity = {
  id: string;
  idea_id: string | null;
  participant_id: string | null;
  title: string;
  description: string;
  status: ActivityStatus;
  created_at: string;
  creator: {
    nickname: string;
    avatar_url: string | null;
  } | null;
};

type User = {
  id: string;
  nickname: string;
  role: string;
};

const statusOptions: {
  value: ActivityStatus;
  label: string;
}[] = [
  { value: "planned", label: "Запланировано" },
  { value: "in_progress", label: "Идёт" },
  { value: "completed", label: "Завершено" },
];

function getHeaders(): Record<string, string> {
  const token =
    typeof window !== "undefined"
      ? sessionStorage.getItem("guest_session_token")
      : null;

  if (!token) return {};

  return {
    "x-guest-session": token,
  };
}

function statusLabel(status: ActivityStatus) {
  return (
    statusOptions.find((option) => option.value === status)?.label ||
    "Запланировано"
  );
}

export default function ReadyActivitiesPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const isModerator =
    user?.role === "CREATOR" || user?.role === "SUPPORT";

  const loadData = useCallback(async () => {
    try {
      const meResponse = await fetch("/api/guest/me", {
        headers: getHeaders(),
        cache: "no-store",
      });

      if (!meResponse.ok) {
        router.replace("/invite");
        return;
      }

      const meData = await meResponse.json();
      const currentUser = meData.participant || meData.user;

      if (!currentUser) {
        router.replace("/invite");
        return;
      }

      setUser(currentUser);

      const response = await fetch("/api/activities/ready", {
        headers: getHeaders(),
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Не удалось загрузить активности");
      }

      const data = await response.json();
      setActivities(data.activities || []);
    } catch (err) {
      console.error(err);
      setError("Не удалось загрузить готовые активности");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();

    const interval = setInterval(loadData, 7000);

    return () => clearInterval(interval);
  }, [loadData]);

  async function submitActivity() {
    setError("");

    if (!title.trim()) {
      setError("Введи название активности");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        editingId
          ? `/api/activities/ready/${editingId}`
          : "/api/activities/ready",
        {
          method: editingId ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
            ...getHeaders(),
          },
          body: JSON.stringify({
            title,
            description,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось сохранить активность");
      }

      setTitle("");
      setDescription("");
      setEditingId(null);

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка сохранения"
      );
    } finally {
      setSaving(false);
    }
  }

  function startEditing(activity: Activity) {
    setEditingId(activity.id);
    setTitle(activity.title);
    setDescription(activity.description);

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEditing() {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setError("");
  }

  async function changeStatus(
    activity: Activity,
    status: ActivityStatus
  ) {
    try {
      const response = await fetch(
        `/api/activities/ready/${activity.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            ...getHeaders(),
          },
          body: JSON.stringify({ status }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось изменить статус");
      }

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка изменения статуса"
      );
    }
  }

  async function deleteActivity(id: string) {
    if (!window.confirm("Удалить эту активность?")) return;

    try {
      const response = await fetch(`/api/activities/ready/${id}`, {
        method: "DELETE",
        headers: getHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось удалить активность");
      }

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка удаления"
      );
    }
  }

  const planned = activities.filter(
    (activity) => activity.status === "planned"
  );

  const inProgress = activities.filter(
    (activity) => activity.status === "in_progress"
  );

  const completed = activities.filter(
    (activity) => activity.status === "completed"
  );

  function renderActivity(activity: Activity) {
    return (
      <article
        key={activity.id}
        className="rounded-2xl border border-[#c8aa77]/20 bg-[#24151d]/75 p-5 backdrop-blur-md transition hover:border-[#c8aa77]/40 md:p-6"
      >
        <div className="flex flex-col gap-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="text-xl font-medium text-[#e4c995]">
                {activity.title}
              </h3>

              {activity.description && (
                <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-white/55">
                  {activity.description}
                </p>
              )}
            </div>

            <span className="shrink-0 rounded-full border border-[#c8aa77]/25 px-3 py-1 text-[9px] tracking-wider text-[#c8aa77]">
              {statusLabel(activity.status)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4">
            <div className="text-xs text-white/40">
              Добавил:{" "}
              <span className="text-white/65">
                {activity.creator?.nickname || "Участник"}
              </span>

              {activity.idea_id && (
                <span className="ml-2 text-[#c8aa77]/70">
                  · Из банка идей
                </span>
              )}
            </div>

            {isModerator && (
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => startEditing(activity)}
                  className="text-xs text-white/50 transition hover:text-[#e4c995]"
                >
                  Редактировать
                </button>

                <button
                  onClick={() => deleteActivity(activity.id)}
                  className="text-xs text-white/50 transition hover:text-red-400"
                >
                  Удалить
                </button>
              </div>
            )}
          </div>

          {isModerator && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[10px] uppercase tracking-wider text-white/30">
                Изменить статус:
              </span>

              {statusOptions.map((option) => (
                <button
                  key={option.value}
                  onClick={() => changeStatus(activity, option.value)}
                  disabled={activity.status === option.value}
                  className={`rounded-lg border px-3 py-2 text-[10px] transition ${
                    activity.status === option.value
                      ? "border-[#c8aa77]/40 bg-[#c8aa77]/15 text-[#e4c995]"
                      : "border-white/10 text-white/45 hover:border-[#c8aa77]/40 hover:text-white"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </article>
    );
  }

  function renderGroup(
    label: string,
    items: Activity[],
    number: string
  ) {
    return (
      <section className="mb-12">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-xs tracking-[0.2em] text-[#c8aa77]/50">
              {number}
            </span>

            <h2 className="text-lg font-medium tracking-wide text-[#e4c995]">
              {label}
            </h2>
          </div>

          <span className="text-xs text-white/35">
            {items.length}
          </span>
        </div>

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 px-5 py-8 text-center text-sm text-white/30">
            Пока здесь пусто
          </div>
        ) : (
          <div className="grid gap-4">
            {items.map(renderActivity)}
          </div>
        )}
      </section>
    );
  }

  return (
    <main
      className="relative min-h-screen overflow-hidden px-5 py-10 text-white"
      style={{
        backgroundImage:
          "linear-gradient(rgba(8, 9, 13, 0.78), rgba(8, 9, 13, 0.9)), url('/images/new-year-bg.png')",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundAttachment: "fixed",
      }}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,#54233344,transparent_65%)]" />

      <div className="relative mx-auto max-w-5xl">
        <button
          type="button"
          onClick={() => router.push("/room/activities")}
          className="mb-12 text-xs tracking-[0.2em] text-[#c8aa77]/70 transition hover:text-[#e4c995]"
        >
          ← НАЗАД К АКТИВНОСТЯМ
        </button>

        <header className="mb-12 text-center">
          <p className="mb-4 text-xs tracking-[0.5em] text-[#c8aa77]">
            NEW YEAR PARTY · 2027
          </p>

          <h1 className="text-4xl font-semibold tracking-[0.1em] sm:text-6xl">
            ГОТОВЫЕ <span className="text-[#e4c995]">АКТИВНОСТИ</span>
          </h1>

          <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-white/50">
            Всё, что мы выбрали для этой ночи. Здесь собрана программа
            нашего праздника — от первых идей до главных событий.
          </p>
        </header>

        {isModerator && (
          <section className="mb-12 rounded-2xl border border-[#c8aa77]/25 bg-[#24151d]/75 p-5 backdrop-blur-md md:p-7">
            <div className="mb-6">
              <p className="text-xs uppercase tracking-[0.25em] text-[#c8aa77]">
                Управление программой
              </p>

              <h2 className="mt-2 text-xl font-medium text-[#e4c995]">
                {editingId ? "Редактирование активности" : "Добавить активность"}
              </h2>
            </div>

            <div className="space-y-4">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={150}
                placeholder="Название активности"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-4 text-sm outline-none transition placeholder:text-white/25 focus:border-[#c8aa77]/60"
              />

              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={1000}
                rows={4}
                placeholder="Описание активности..."
                className="w-full resize-none rounded-xl border border-white/10 bg-black/30 px-4 py-4 text-sm outline-none transition placeholder:text-white/25 focus:border-[#c8aa77]/60"
              />

              {error && (
                <p className="text-sm text-red-400">{error}</p>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  onClick={submitActivity}
                  disabled={saving}
                  className="rounded-xl bg-[#c8aa77] px-6 py-3 text-xs font-semibold uppercase tracking-wider text-[#171014] transition hover:bg-[#e4c995] disabled:opacity-50"
                >
                  {saving
                    ? "Сохранение..."
                    : editingId
                      ? "Сохранить изменения"
                      : "Добавить активность"}
                </button>

                {editingId && (
                  <button
                    onClick={cancelEditing}
                    className="rounded-xl border border-white/15 px-6 py-3 text-xs text-white/65 transition hover:bg-white/5"
                  >
                    Отмена
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {!isModerator && error && (
          <p className="mb-6 text-center text-sm text-red-400">
            {error}
          </p>
        )}

        {loading ? (
          <div className="py-16 text-center text-sm text-white/40">
            Загружаем программу вечера...
          </div>
        ) : activities.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#c8aa77]/20 bg-[#24151d]/40 px-6 py-16 text-center backdrop-blur-md">
            <div className="mb-5 text-4xl text-[#c8aa77]/70">✳</div>

            <h2 className="text-xl font-medium text-[#e4c995]">
              Программа пока формируется
            </h2>

            <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-white/40">
              Здесь появятся активности, которые мы выберем для
              новогодней ночи. Самое интересное ещё впереди.
            </p>
          </div>
        ) : (
          <>
            {renderGroup("ЗАПЛАНИРОВАНО", planned, "01")}
            {renderGroup("СЕЙЧАС ПРОИСХОДИТ", inProgress, "02")}
            {renderGroup("ЗАВЕРШЕНО", completed, "03")}
          </>
        )}

        <footer className="mt-16 border-t border-white/10 pt-6 text-center">
          <p className="text-[10px] tracking-[0.4em] text-white/25">
            ONE NIGHT · ONE TEAM · NEW YEAR 2027
          </p>
        </footer>
      </div>
    </main>
  );
}
