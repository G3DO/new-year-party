
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Idea = {
  id: string;
  participant_id: string;
  title: string;
  description: string;
  status: string;
  created_at: string;
  creator: {
    nickname: string;
    avatar_url: string | null;
  } | null;
  vote_count: number;
  my_vote: boolean;
};

type User = {
  id: string;
  nickname: string;
  role: string;
};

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

export default function IdeasPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [ideas, setIdeas] = useState<Idea[]>([]);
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

      const response = await fetch("/api/activities/ideas", {
        headers: getHeaders(),
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Не удалось загрузить идеи");
      }

      const data = await response.json();

      setIdeas(data.ideas || []);
    } catch (err) {
      console.error(err);
      setError("Не удалось загрузить банк идей");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();

    const interval = setInterval(loadData, 7000);

    return () => clearInterval(interval);
  }, [loadData]);

  async function submitIdea() {
    setError("");

    if (!title.trim()) {
      setError("Введи название идеи");
      return;
    }

    setSaving(true);

    try {
      const url = editingId
        ? `/api/activities/ideas/${editingId}`
        : "/api/activities/ideas";

      const response = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...getHeaders(),
        },
        body: JSON.stringify({
          title,
          description,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось сохранить идею");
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

  function startEditing(idea: Idea) {
    setEditingId(idea.id);
    setTitle(idea.title);
    setDescription(idea.description);

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteIdea(id: string) {
    if (!window.confirm("Удалить эту идею?")) return;

    try {
      const response = await fetch(`/api/activities/ideas/${id}`, {
        method: "DELETE",
        headers: getHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось удалить идею");
      }

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка удаления"
      );
    }
  }

  async function toggleVote(idea: Idea) {
    try {
      const response = await fetch(
        `/api/activities/ideas/${idea.id}/vote`,
        {
          method: idea.my_vote ? "DELETE" : "POST",
          headers: getHeaders(),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось изменить голос");
      }

      setIdeas((current) =>
        current.map((item) =>
          item.id === idea.id
            ? {
                ...item,
                my_vote: data.voted,
                vote_count: Math.max(
                  0,
                  item.vote_count + (data.voted ? 1 : -1)
                ),
              }
            : item
        )
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка голосования"
      );

      await loadData();
    }
  }

  async function approveIdea(id: string) {
    if (!window.confirm("Перенести идею в готовые активности?")) {
      return;
    }

    try {
      const response = await fetch(
        `/api/activities/ideas/${id}/approve`,
        {
          method: "POST",
          headers: getHeaders(),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось одобрить идею");
      }

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка одобрения"
      );
    }
  }

  function cancelEditing() {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setError("");
  }

  return (
    <main
  className="min-h-screen text-white"
  style={{
    backgroundImage:
      "linear-gradient(rgba(8, 9, 13, 0.78), rgba(8, 9, 13, 0.9)), url('/images/new-year-bg.png')",
    backgroundSize: "cover",
    backgroundPosition: "center",
    backgroundAttachment: "fixed",
  }}
>
      <div className="mx-auto max-w-5xl px-5 pb-20 pt-10 md:px-8">
        <button
          onClick={() => router.push("/room/activities")}
          className="mb-10 text-sm text-white/50 transition hover:text-white"
        >
          ← Назад к активностям
        </button>

        <header className="mb-12">
          <div className="mb-4 text-xs uppercase tracking-[0.35em] text-amber-400/80">
            New Year Party · 2027
          </div>

          <h1 className="text-4xl font-semibold tracking-tight md:text-6xl">
            БАНК <span className="text-amber-400">ИДЕЙ</span>
          </h1>

          <p className="mt-5 max-w-xl text-sm leading-7 text-white/55 md:text-base">
            Здесь рождается программа нашей ночи. Предлагай идеи,
            поддерживай понравившиеся и вместе решай, чем запомнится
            этот Новый год.
          </p>
        </header>

        <section className="mb-12 rounded-2xl border border-white/10 bg-white/[0.035] p-5 md:p-7">
          <div className="mb-6 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-amber-400">
                Твоя идея
              </p>

              <h2 className="mt-2 text-xl font-medium">
                {editingId ? "Редактирование" : "Предложить активность"}
              </h2>
            </div>

            <span className="text-2xl text-amber-400/70">✳</span>
          </div>

          <div className="space-y-4">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={150}
              placeholder="Название идеи"
              className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-4 text-sm outline-none transition placeholder:text-white/25 focus:border-amber-400/50"
            />

            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={1000}
              rows={4}
              placeholder="Расскажи, как это будет происходить..."
              className="w-full resize-none rounded-xl border border-white/10 bg-black/30 px-4 py-4 text-sm outline-none transition placeholder:text-white/25 focus:border-amber-400/50"
            />

            {error && (
              <p className="text-sm text-red-400">{error}</p>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                onClick={submitIdea}
                disabled={saving}
                className="rounded-xl bg-amber-400 px-6 py-3 text-xs font-semibold uppercase tracking-wider text-black transition hover:bg-amber-300 disabled:opacity-50"
              >
                {saving
                  ? "Сохранение..."
                  : editingId
                    ? "Сохранить изменения"
                    : "Опубликовать идею"}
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

        <section>
          <div className="mb-6 flex items-end justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.25em] text-white/35">
                Голосование открыто
              </p>

              <h2 className="mt-2 text-2xl font-medium">
                Предложения участников
              </h2>
            </div>

            <span className="text-sm text-white/40">
              {ideas.length} идей
            </span>
          </div>

          {loading ? (
            <div className="py-16 text-center text-sm text-white/35">
              Загружаем идеи...
            </div>
          ) : ideas.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 px-6 py-16 text-center">
              <div className="mb-4 text-4xl text-amber-400/70">✳</div>

              <h3 className="text-lg font-medium">
                Пока здесь тихо
              </h3>

              <p className="mt-2 text-sm text-white/40">
                Стань первым, кто предложит идею для нашей вечеринки.
              </p>
            </div>
          ) : (
            <div className="grid gap-4">
              {ideas.map((idea) => {
                const isOwner =
                  user?.id === idea.participant_id;

                return (
                  <article
                    key={idea.id}
                    className="rounded-2xl border border-white/10 bg-white/[0.025] p-5 transition hover:border-amber-400/25 md:p-6"
                  >
                    <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                          <span className="text-[11px] uppercase tracking-wider text-amber-400/80">
                            Предложение
                          </span>

                          <span className="text-xs text-white/25">
                            ·
                          </span>

                          <span className="text-xs text-white/40">
                            {idea.creator?.nickname || "Участник"}
                          </span>
                        </div>

                        <h3 className="text-xl font-medium">
                          {idea.title}
                        </h3>

                        {idea.description && (
                          <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-white/55">
                            {idea.description}
                          </p>
                        )}

                        <div className="mt-5 flex flex-wrap gap-3">
                          {isOwner && (
                            <>
                              <button
                                onClick={() => startEditing(idea)}
                                className="text-xs text-white/45 transition hover:text-amber-400"
                              >
                                Редактировать
                              </button>

                              <button
                                onClick={() => deleteIdea(idea.id)}
                                className="text-xs text-white/45 transition hover:text-red-400"
                              >
                                Удалить
                              </button>
                            </>
                          )}

                          {isModerator && (
                            <button
                              onClick={() => approveIdea(idea.id)}
                              className="text-xs text-amber-400 transition hover:text-amber-300"
                            >
                              ✓ Одобрить идею
                            </button>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => toggleVote(idea)}
                        className={`flex min-w-[105px] items-center justify-center gap-3 self-start rounded-xl border px-5 py-3 transition ${
                          idea.my_vote
                            ? "border-amber-400/50 bg-amber-400/10 text-amber-300"
                            : "border-white/10 bg-black/20 text-white/65 hover:border-amber-400/40"
                        }`}
                      >
                        <span className="text-lg">
                          {idea.my_vote ? "♥" : "♡"}
                        </span>

                        <span className="text-sm font-medium tabular-nums">
                          {idea.vote_count}
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <footer className="mt-14 border-t border-white/10 pt-6 text-center">
          <p className="text-xs tracking-wider text-white/25">
            ONE NIGHT · ONE TEAM · NEW YEAR 2027
          </p>
        </footer>
      </div>
    </main>
  );
}
