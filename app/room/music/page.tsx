
"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";

type MusicTrack = {
  id: string;
  participant_id: string;
  title: string;
  artist: string;
  link: string | null;
  platform: "spotify" | "youtube" | "vk" | "yandex" | "other";
  is_played: boolean;
  created_at: string;
  vote_count: number;
  my_vote: boolean;
  participants: {
    nickname: string;
    avatar_url: string | null;
  } | null;
};

type Filter = "all" | "popular" | "played";

function getHeaders(): HeadersInit {
  const token = sessionStorage.getItem("guest_session_token");
  return token ? { "x-guest-session": token } : {};
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const platformNames: Record<string, string> = {
  spotify: "Spotify",
  youtube: "YouTube",
  vk: "VK Music",
  yandex: "Яндекс Музыка",
  other: "Другая платформа",
};

export default function MusicPage() {
  const router = useRouter();

  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<{
    id: string;
    role: string;
  } | null>(null);

  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [link, setLink] = useState("");
  const [platform, setPlatform] =
    useState<MusicTrack["platform"]>("youtube");

  const [saving, setSaving] = useState(false);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [duplicate, setDuplicate] = useState<{
    id: string;
    title: string;
    artist: string;
  } | null>(null);

  const isManager =
    currentUser?.role === "CREATOR" ||
    currentUser?.role === "SUPPORT";

  const loadMusic = useCallback(async () => {
    try {
      const response = await fetch("/api/music", {
        cache: "no-store",
        headers: getHeaders(),
      });

      if (response.status === 401) {
        router.replace("/invite");
        return;
      }

      if (!response.ok) {
        throw new Error("Не удалось загрузить музыкальный список");
      }

      const result = await response.json();
      setTracks(result.suggestions || []);
      setError("");
    } catch (err) {
      console.error("MUSIC LOAD ERROR:", err);
      setError("Не удалось загрузить музыку. Попробуй обновить страницу.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    async function checkUser() {
      try {
        const response = await fetch("/api/guest/me", {
          cache: "no-store",
          headers: getHeaders(),
        });

        if (response.status === 401) {
          router.replace("/invite");
          return;
        }

        if (!response.ok) {
          throw new Error("Не удалось проверить доступ");
        }

        const result = await response.json();

        setCurrentUser({
          id: result.participant.id,
          role: result.participant.role,
        });
      } catch (err) {
        console.error("MUSIC AUTH ERROR:", err);
        setError("Не удалось проверить доступ к комнате.");
      }
    }

    checkUser();
    loadMusic();

    const interval = setInterval(loadMusic, 5000);

    return () => clearInterval(interval);
  }, [loadMusic, router]);

  async function addTrack(
    event: FormEvent<HTMLFormElement>,
    allowDuplicate = false
  ) {
    event.preventDefault();

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/music", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getHeaders(),
        },
        body: JSON.stringify({
          title,
          artist,
          link,
          platform,
          allow_duplicate: allowDuplicate,
        }),
      });

      const result = await response.json();

      if (response.status === 409 && result.duplicate) {
        setDuplicate(result.existing);
        setError(
          result.message ||
            "Такой трек уже есть в списке. Можно проголосовать за него."
        );
        return;
      }

      if (!response.ok) {
        throw new Error(result.error || "Не удалось добавить трек");
      }

      setTitle("");
      setArtist("");
      setLink("");
      setPlatform("youtube");
      setDuplicate(null);
      setError("");
      setSuccess("Трек добавлен в общий плейлист!");

      await loadMusic();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка добавления трека"
      );
    } finally {
      setSaving(false);
    }
  }

  async function vote(track: MusicTrack) {
    if (votingId) return;

    setVotingId(track.id);
    setError("");

    try {
      const response = await fetch("/api/music/vote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getHeaders(),
        },
        body: JSON.stringify({
          suggestion_id: track.id,
          voted: !track.my_vote,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Не удалось сохранить голос");
      }

      await loadMusic();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка голосования"
      );
    } finally {
      setVotingId(null);
    }
  }

  async function togglePlayed(track: MusicTrack) {
    if (!isManager || actionId) return;

    setActionId(track.id);
    setError("");

    try {
      const response = await fetch(`/api/music/${track.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...getHeaders(),
        },
        body: JSON.stringify({
          is_played: !track.is_played,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Не удалось обновить трек");
      }

      await loadMusic();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка обновления"
      );
    } finally {
      setActionId(null);
    }
  }

  async function deleteTrack(track: MusicTrack) {
    if (!isManager || actionId) return;

    const confirmed = window.confirm(
      `Удалить трек «${track.title} — ${track.artist}»?`
    );

    if (!confirmed) return;

    setActionId(track.id);
    setError("");

    try {
      const response = await fetch(`/api/music/${track.id}`, {
        method: "DELETE",
        headers: getHeaders(),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Не удалось удалить трек");
      }

      setSuccess("Трек удалён из плейлиста.");
      await loadMusic();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка удаления"
      );
    } finally {
      setActionId(null);
    }
  }

  const visibleTracks = tracks.filter((track) => {
    if (filter === "played") return track.is_played;
    if (filter === "popular") return !track.is_played;
    return true;
  });

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#10090d] bg-[url('/images/new-year-bg.png')] bg-cover bg-center bg-fixed px-4 py-8 text-white sm:px-6">
      <div className="pointer-events-none fixed inset-0 bg-[#10090d]/60" />
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,#54233355,transparent_65%)]" />

      <div className="relative mx-auto max-w-5xl">
        <button
          type="button"
          onClick={() => router.push("/room")}
          className="mb-8 rounded-xl border border-[#c8aa77]/30 bg-[#24151d]/70 px-4 py-2 text-sm text-[#e4c995] transition hover:bg-[#39232b]"
        >
          ← Назад в комнату
        </button>

        <div className="text-center">
          <p className="text-xs tracking-[0.4em] text-[#c8aa77]">
            NEW YEAR PARTY · 2027
          </p>

          <h1 className="mt-3 text-4xl font-semibold text-[#e4c995] sm:text-5xl">
            Наша музыка
          </h1>

          <p className="mt-4 text-sm text-white/50">
            Собираем саундтрек нашей новогодней вечеринки.
          </p>
        </div>

        {error && (
          <div className="mt-6 rounded-xl border border-red-400/20 bg-red-950/40 p-3 text-center text-sm text-red-200">
            {error}

            {duplicate && (
              <div className="mt-3">
                <p className="font-medium text-white">
                  {duplicate.title} — {duplicate.artist}
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setDuplicate(null);
                    setError("");
                    document
                      .getElementById(`track-${duplicate.id}`)
                      ?.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      });
                  }}
                  className="mt-2 rounded-lg border border-[#c8aa77]/40 px-4 py-2 text-xs text-[#e4c995] transition hover:bg-[#39232b]"
                >
                  Найти существующий трек
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const form = document.getElementById(
                      "music-add-form"
                    ) as HTMLFormElement | null;

                    if (form) {
                      addTrack(
                        {
                          preventDefault: () => {},
                        } as FormEvent<HTMLFormElement>,
                        true
                      );
                    }
                  }}
                  className="ml-2 mt-2 rounded-lg bg-[#b99a68] px-4 py-2 text-xs font-medium text-[#1b1015] transition hover:bg-[#d3b77f] disabled:opacity-50"
                >
                  Всё равно добавить
                </button>
              </div>
            )}
          </div>
        )}

        {success && (
          <p className="mt-6 rounded-xl border border-green-400/20 bg-green-950/30 p-3 text-center text-sm text-green-200">
            {success}
          </p>
        )}

        <form
          id="music-add-form"
          onSubmit={(event) => addTrack(event)}
          className="mt-10 rounded-3xl border border-[#c8aa77]/30 bg-[#24151d]/85 p-6 shadow-xl backdrop-blur-md"
        >
          <p className="text-xs tracking-[0.25em] text-[#c8aa77]">
            ADD TO PLAYLIST
          </p>

          <h2 className="mt-3 text-2xl text-[#e4c995]">
            + Предложить трек
          </h2>

          <p className="mt-2 text-sm text-white/45">
            Добавь песню, которая должна прозвучать на нашей вечеринке.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm text-[#e4c995]">
                Название трека
              </label>

              <input
                required
                maxLength={150}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Например, Blinding Lights"
                className="mt-2 w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-white outline-none placeholder:text-white/25 focus:border-[#c8aa77]"
              />
            </div>

            <div>
              <label className="block text-sm text-[#e4c995]">
                Исполнитель
              </label>

              <input
                required
                maxLength={150}
                value={artist}
                onChange={(event) => setArtist(event.target.value)}
                placeholder="Например, The Weeknd"
                className="mt-2 w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-white outline-none placeholder:text-white/25 focus:border-[#c8aa77]"
              />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm text-[#e4c995]">
                Ссылка на трек (необязательно)
              </label>

              <input
                type="url"
                maxLength={1000}
                value={link}
                onChange={(event) => setLink(event.target.value)}
                placeholder="https://..."
                className="mt-2 w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-white outline-none placeholder:text-white/25 focus:border-[#c8aa77]"
              />
            </div>

            <div>
              <label className="block text-sm text-[#e4c995]">
                Платформа
              </label>

              <select
                value={platform}
                onChange={(event) =>
                  setPlatform(
                    event.target.value as MusicTrack["platform"]
                  )
                }
                className="mt-2 w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d] px-4 py-3 text-white outline-none focus:border-[#c8aa77]"
              >
                <option value="spotify">Spotify</option>
                <option value="youtube">YouTube</option>
                <option value="vk">VK Music</option>
                <option value="yandex">Яндекс Музыка</option>
                <option value="other">Другая платформа</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || !title.trim() || !artist.trim()}
            className="mt-6 w-full rounded-xl bg-[#b99a68] px-5 py-3 font-medium text-[#1b1015] transition hover:bg-[#d3b77f] disabled:opacity-50"
          >
            {saving ? "Добавляем..." : "Добавить в плейлист"}
          </button>
        </form>

        <section className="mt-12">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs tracking-[0.25em] text-[#c8aa77]">
                PARTY PLAYLIST
              </p>

              <h2 className="mt-2 text-3xl text-[#e4c995]">
                Общий плейлист
              </h2>

              <p className="mt-2 text-sm text-white/40">
                Всего предложено треков: {tracks.length}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["all", "Все треки"],
                  ["popular", "В очереди"],
                  ["played", "Уже играли"],
                ] as [Filter, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={`rounded-xl border px-3 py-2 text-xs transition ${
                    filter === value
                      ? "border-[#c8aa77] bg-[#b99a68] text-[#1b1015]"
                      : "border-[#c8aa77]/25 bg-[#24151d]/70 text-[#e4c995] hover:bg-[#39232b]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <p className="mt-10 text-center text-[#c8aa77]">
              Загружаем плейлист...
            </p>
          ) : visibleTracks.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-[#c8aa77]/20 bg-[#24151d]/70 p-8 text-center">
              <p className="text-lg text-[#e4c995]">
                {filter === "played"
                  ? "Пока нет проигранных треков."
                  : "Пока здесь нет предложений."}
              </p>

              <p className="mt-2 text-sm text-white/40">
                Добавь первую песню и начни собирать наш плейлист!
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              {visibleTracks.map((track, index) => (
                <article
                  id={`track-${track.id}`}
                  key={track.id}
                  className={`rounded-2xl border bg-[#24151d]/85 p-5 shadow-lg backdrop-blur-md transition ${
                    track.is_played
                      ? "border-emerald-400/20"
                      : "border-[#c8aa77]/25 hover:border-[#c8aa77]/50"
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#c8aa77]/30 bg-[#39232b] text-xl text-[#e4c995]">
                      {track.is_played ? "✓" : "♫"}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="break-words text-lg font-medium text-[#e4c995]">
                          {track.title}
                        </h3>

                        {track.is_played && (
                          <span className="rounded-full border border-emerald-400/20 bg-emerald-950/40 px-2 py-1 text-[10px] text-emerald-300">
                            УЖЕ ИГРАЛИ
                          </span>
                        )}

                        {index === 0 && filter !== "played" && !track.is_played && (
                          <span className="rounded-full border border-[#c8aa77]/30 bg-[#39232b] px-2 py-1 text-[10px] text-[#e4c995]">
                            В ЛИДЕРАХ
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-sm text-white/65">
                        {track.artist}
                      </p>

                      <p className="mt-3 text-xs text-white/40">
                        Предложил: {track.participants?.nickname || "Участник"}
                      </p>

                      <p className="mt-1 text-[11px] text-white/30">
                        {formatDate(track.created_at)} · {platformNames[track.platform] || "Другая платформа"}
                      </p>

                      {track.link && (
                        <a
                          href={track.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 inline-block text-xs text-[#e4c995] underline underline-offset-4 hover:text-white"
                        >
                          Открыть трек ↗
                        </a>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-center gap-2">
                      <button
                        type="button"
                        disabled={votingId !== null}
                        onClick={() => vote(track)}
                        className={`flex min-w-[66px] flex-col items-center rounded-xl border px-3 py-2 transition disabled:opacity-50 ${
                          track.my_vote
                            ? "border-[#c8aa77] bg-[#b99a68] text-[#1b1015]"
                            : "border-[#c8aa77]/30 bg-[#39232b] text-[#e4c995] hover:bg-[#4a2d37]"
                        }`}
                      >
                        <span className="text-lg">
                          {votingId === track.id
                            ? "..."
                            : track.my_vote
                              ? "♥"
                              : "♡"}
                        </span>

                        <span className="text-xs font-semibold">
                          {track.vote_count}
                        </span>
                      </button>
                    </div>
                  </div>

                  {isManager && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-[#c8aa77]/15 pt-4">
                      <button
                        type="button"
                        disabled={actionId !== null}
                        onClick={() => togglePlayed(track)}
                        className="rounded-lg border border-[#c8aa77]/30 px-3 py-2 text-xs text-[#e4c995] transition hover:bg-[#39232b] disabled:opacity-50"
                      >
                        {actionId === track.id
                          ? "Сохраняем..."
                          : track.is_played
                            ? "Вернуть в очередь"
                            : "Отметить как проигранный"}
                      </button>

                      <button
                        type="button"
                        disabled={actionId !== null}
                        onClick={() => deleteTrack(track)}
                        className="rounded-lg border border-red-400/20 px-3 py-2 text-xs text-red-300 transition hover:bg-red-950/40 disabled:opacity-50"
                      >
                        Удалить трек
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        <p className="mt-14 text-center text-xs tracking-widest text-white/30">
          NEW YEAR PARTY · 2027
        </p>
      </div>
    </main>
  );
}
