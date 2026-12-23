
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Dish = {
  id: string;
  participant_id: string;
  title: string;
  description: string;
  category: string;
  photo_url: string | null;
  allergens: string[];
  status: "pending" | "approved" | "rejected";
  created_at: string;
  participants: {
    nickname: string;
    avatar_url: string | null;
  } | null;
};

type Participant = {
  id: string;
  nickname: string;
  role: string;
};

const categories = [
  "Закуски",
  "Салаты",
  "Горячее",
  "Гарниры",
  "Десерты",
  "Напитки",
  "Другое",
];

function getHeaders(): HeadersInit {
  const token = sessionStorage.getItem("guest_session_token");
  return token ? { "x-guest-session": token } : {};
}

export default function DishesSection() {
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [myVotes, setMyVotes] = useState<string[]>([]);
  const [participant, setParticipant] = useState<Participant | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Закуски");
  const [allergens, setAllergens] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Защита от одновременных запросов и устаревших ответов.
  const votingRef = useRef(false);
  const refreshVersionRef = useRef(0);
  const loadRequestRef = useRef(0);

  const canModerate =
    participant?.role === "CREATOR" || participant?.role === "SUPPORT";

  const loadDishes = useCallback(async (force = false) => {
    if (votingRef.current && !force) return;

    const version = refreshVersionRef.current;
    const requestId = ++loadRequestRef.current;

    try {
      const headers = getHeaders();

      const [dishResponse, voteResponse] = await Promise.all([
        fetch("/api/dishes", { cache: "no-store", headers }),
        fetch("/api/dishes/votes", { cache: "no-store", headers }),
      ]);

      if (!dishResponse.ok || !voteResponse.ok) {
        throw new Error("Не удалось загрузить меню");
      }

      const dishData = await dishResponse.json();
      const voteData = await voteResponse.json();

      // Старый запрос не должен перезаписывать новые данные.
      if (
        version !== refreshVersionRef.current ||
        requestId !== loadRequestRef.current
      ) {
        return;
      }

      setDishes(dishData.dishes || []);
      setCounts(voteData.counts || {});
      setMyVotes(voteData.myVotes || []);
      setError("");
    } catch (err) {
      console.error(err);

      if (
        version === refreshVersionRef.current &&
        requestId === loadRequestRef.current
      ) {
        setError("Не удалось загрузить блюда. Попробуй обновить страницу.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadParticipant = useCallback(async () => {
    try {
      const response = await fetch("/api/guest/me", {
        cache: "no-store",
        headers: getHeaders(),
      });

      if (!response.ok) return;

      const data = await response.json();
      setParticipant(data.participant);
    } catch (err) {
      console.error("Не удалось определить роль участника:", err);
    }
  }, []);

  useEffect(() => {
    loadParticipant();
    loadDishes();

    const interval = setInterval(() => {
      loadDishes();
      loadParticipant();
    }, 5000);

    return () => clearInterval(interval);
  }, [loadDishes, loadParticipant]);

  function selectPhoto(file: File | null) {
    if (photoPreview) URL.revokeObjectURL(photoPreview);

    setPhoto(file);
    setPhotoPreview("");
    setError("");

    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setPhoto(null);
      setError("Выбери фотографию JPG, PNG или WebP");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setPhoto(null);
      setError("Максимальный размер фотографии — 10 МБ");
      return;
    }

    setPhotoPreview(URL.createObjectURL(file));
  }

  async function addDish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      let photoUrl: string | null = null;

      if (photo) {
        const formData = new FormData();
        formData.append("file", photo);

        const uploadResponse = await fetch("/api/dishes/upload", {
          method: "POST",
          headers: getHeaders(),
          body: formData,
        });

        const uploadData = await uploadResponse.json();

        if (!uploadResponse.ok) {
          throw new Error(uploadData.error || "Ошибка загрузки фотографии");
        }

        photoUrl = uploadData.photo_url;
      }

      const response = await fetch("/api/dishes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getHeaders(),
        },
        body: JSON.stringify({
          title,
          description,
          category,
          allergens: allergens
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
          photo_url: photoUrl,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось добавить блюдо");
      }

      setTitle("");
      setDescription("");
      setCategory("Закуски");
      setAllergens("");
      selectPhoto(null);

      setSuccess("Блюдо добавлено! Теперь его видят все участники.");

      await loadDishes(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка добавления блюда"
      );
    } finally {
      setSaving(false);
    }
  }

  async function vote(dishId: string, currentlyVoted: boolean) {
    if (votingRef.current) return;

    votingRef.current = true;
    setVotingId(dishId);
    setError("");
    setSuccess("");

    // Инвалидируем загрузки, начавшиеся до голосования.
    refreshVersionRef.current++;

    try {
      const response = await fetch(`/api/dishes/${dishId}/vote`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getHeaders(),
        },
        body: JSON.stringify({
          voted: !currentlyVoted,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось проголосовать");
      }

      // Загружаем актуальные голоса, не дожидаясь таймера.
      await loadDishes(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка голосования"
      );

      // При ошибке тоже синхронизируем состояние с сервером.
      await loadDishes(true);
    } finally {
      votingRef.current = false;
      setVotingId(null);
    }
  }

  async function moderateDish(
    dishId: string,
    status: "approved" | "rejected"
  ) {
    const action = status === "approved" ? "одобрить" : "отклонить";

    if (!window.confirm(`Ты действительно хочешь ${action} это блюдо?`)) {
      return;
    }

    setModeratingId(dishId);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`/api/dishes/${dishId}/moderate`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...getHeaders(),
        },
        body: JSON.stringify({ status }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось изменить статус блюда");
      }

      setSuccess(
        status === "approved"
          ? "Блюдо одобрено."
          : "Блюдо отклонено."
      );

      await loadDishes(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка модерации"
      );
    } finally {
      setModeratingId(null);
    }
  }

  function statusLabel(status: Dish["status"]) {
    if (status === "approved") return "✓ Одобрено";
    if (status === "rejected") return "Отклонено";
    return "◷ На рассмотрении";
  }

  const sortedDishes = [...dishes].sort((a, b) => {
    const order = { approved: 0, pending: 1, rejected: 2 };
    return order[a.status] - order[b.status];
  });

  return (
    <section className="mt-8">
      <div className="mb-6 text-center">
        <p className="text-xs tracking-[0.35em] text-[#c8aa77]">
          OUR FESTIVE MENU
        </p>
        <h2 className="mt-3 text-3xl font-semibold text-[#e4c995]">
          Предлагаем блюда
        </h2>
        <p className="mt-3 text-sm text-white/50">
          Добавляй свои идеи и голосуй за предложения остальных.
        </p>
      </div>

      <form
        onSubmit={addDish}
        className="rounded-3xl border border-[#c8aa77]/30 bg-[#24151d]/85 p-5 shadow-xl backdrop-blur-md sm:p-6"
      >
        <h3 className="text-xl text-[#e4c995]">+ Предложить блюдо</h3>

        <div className="mt-5 space-y-4">
          <div>
            <label className="mb-2 block text-sm text-[#e4c995]">
              Название блюда *
            </label>
            <input
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Оливье"
              className="w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-sm outline-none placeholder:text-white/25 focus:border-[#c8aa77]"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm text-[#e4c995]">
              Категория
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d] px-4 py-3 text-sm text-white outline-none"
            >
              {categories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-2 block text-sm text-[#e4c995]">
              Описание
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="Состав, особенности приготовления..."
              className="w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-sm outline-none placeholder:text-white/25 focus:border-[#c8aa77]"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm text-[#e4c995]">
              Аллергены
            </label>
            <input
              value={allergens}
              onChange={(e) => setAllergens(e.target.value)}
              placeholder="Например: арахис, молоко, глютен"
              className="w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-sm outline-none placeholder:text-white/25 focus:border-[#c8aa77]"
            />
            <p className="mt-1 text-xs text-white/30">
              Перечисляй через запятую
            </p>
          </div>

          <div>
            <label className="mb-2 block text-sm text-[#e4c995]">
              Фотография блюда
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={(e) => selectPhoto(e.target.files?.[0] || null)}
              className="block w-full text-sm text-white/60 file:mr-3 file:rounded-xl file:border-0 file:bg-[#b99a68] file:px-4 file:py-2 file:text-sm file:text-[#1b1015]"
            />
            <p className="mt-2 text-xs text-white/30">
              JPG, PNG или WebP. Максимум 10 МБ.
            </p>

            {photoPreview && (
              <div className="mt-4">
                <img
                  src={photoPreview}
                  alt="Предпросмотр блюда"
                  className="max-h-64 w-full rounded-xl object-cover"
                />
                <button
                  type="button"
                  onClick={() => selectPhoto(null)}
                  className="mt-2 text-xs text-red-300"
                >
                  Удалить фотографию
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="w-full rounded-xl bg-[#b99a68] px-5 py-3 font-medium text-[#1b1015] transition hover:bg-[#d3b77f] disabled:opacity-50"
          >
            {saving ? "Добавляем..." : "Добавить блюдо"}
          </button>
        </div>
      </form>

      {error && (
        <p className="mt-4 rounded-xl border border-red-400/20 bg-red-950/40 p-3 text-center text-sm text-red-200">
          {error}
        </p>
      )}

      {success && (
        <p className="mt-4 rounded-xl border border-green-400/20 bg-green-950/30 p-3 text-center text-sm text-green-200">
          {success}
        </p>
      )}

      <div className="mb-4 mt-10 flex items-center justify-between">
        <h3 className="text-2xl text-[#e4c995]">Общее меню</h3>
        <span className="text-xs text-white/40">
          {dishes.length} блюд
        </span>
      </div>

      {loading ? (
        <p className="py-8 text-center text-sm text-white/40">
          Загружаем блюда...
        </p>
      ) : sortedDishes.length === 0 ? (
        <div className="rounded-2xl border border-[#c8aa77]/20 bg-[#24151d]/70 p-8 text-center text-sm text-white/45">
          Пока никто не предложил блюда. Будь первым!
        </div>
      ) : (
        <div className="space-y-4">
          {sortedDishes.map((dish) => {
            const voted = myVotes.includes(dish.id);
            const moderating = moderatingId === dish.id;
            const voting = votingId === dish.id;

            return (
              <article
                key={dish.id}
                className="overflow-hidden rounded-2xl border border-[#c8aa77]/25 bg-[#24151d]/85 shadow-xl backdrop-blur-md"
              >
                {dish.photo_url && (
                  <img
                    src={dish.photo_url}
                    alt={dish.title}
                    className="max-h-72 w-full object-cover"
                  />
                )}

                <div className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs uppercase tracking-wider text-[#c8aa77]">
                      {dish.category}
                    </span>
                    <span className="text-xs text-white/45">
                      {statusLabel(dish.status)}
                    </span>
                  </div>

                  <h4 className="mt-3 text-xl font-medium text-[#e4c995]">
                    {dish.title}
                  </h4>

                  {dish.description && (
                    <p className="mt-2 whitespace-pre-wrap text-sm text-white/65">
                      {dish.description}
                    </p>
                  )}

                  {dish.allergens?.length > 0 && (
                    <div className="mt-3 rounded-xl border border-amber-400/20 bg-amber-950/20 p-3">
                      <p className="text-xs text-amber-200">
                        ⚠ Аллергены: {dish.allergens.join(", ")}
                      </p>
                    </div>
                  )}

                  <p className="mt-3 text-xs text-white/35">
                    Предложил: {dish.participants?.nickname || "Участник"}
                  </p>

                  {canModerate && (
                    <div className="mt-5 rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/45 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium tracking-wider text-[#c8aa77]">
                          МОДЕРАЦИЯ
                        </p>
                        <span className="text-xs text-white/40">
                          {participant?.role === "CREATOR"
                            ? "Создатель"
                            : "Модератор"}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        {dish.status !== "approved" && (
                          <button
                            type="button"
                            disabled={moderating}
                            onClick={() => moderateDish(dish.id, "approved")}
                            className="rounded-lg border border-emerald-400/30 bg-emerald-950/30 px-4 py-2 text-xs text-emerald-200 transition hover:bg-emerald-900/50 disabled:opacity-50"
                          >
                            {moderating ? "Сохраняем..." : "✓ Одобрить"}
                          </button>
                        )}

                        {dish.status !== "rejected" && (
                          <button
                            type="button"
                            disabled={moderating}
                            onClick={() => moderateDish(dish.id, "rejected")}
                            className="rounded-lg border border-red-400/30 bg-red-950/30 px-4 py-2 text-xs text-red-200 transition hover:bg-red-900/50 disabled:opacity-50"
                          >
                            {moderating ? "Сохраняем..." : "Отклонить"}
                          </button>
                        )}
                      </div>

                      <p className="mt-3 text-xs text-white/35">
                        Решение можно изменить в любое время.
                      </p>
                    </div>
                  )}

                  {dish.status !== "rejected" && (
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={votingId !== null}
                        onClick={() => vote(dish.id, voted)}
                        className={`rounded-xl px-5 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          voted
                            ? "border border-[#c8aa77]/60 bg-[#4a2d37] text-[#e4c995]"
                            : "bg-[#b99a68] text-[#1b1015] hover:bg-[#d3b77f]"
                        }`}
                      >
                        {voting
                          ? "Сохраняем..."
                          : voted
                            ? "✓ Ваш голос · Отменить"
                            : "♡ Голосовать"}
                      </button>

                      <span className="text-sm text-[#e4c995]">
                        ♥ {counts[dish.id] || 0} голосов
                      </span>
                    </div>
                  )}

                  {dish.status === "rejected" && (
                    <p className="mt-4 text-xs text-white/35">
                      Голосование за это блюдо закрыто.
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
