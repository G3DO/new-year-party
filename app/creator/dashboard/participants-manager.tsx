
"use client";

import { useEffect, useState } from "react";

type Participant = {
  id: string;
  nickname: string;
  avatar_url: string | null;
  role: "CREATOR" | "SUPPORT" | "GUEST";
  status: string;
  created_at: string;
};

export default function ParticipantsManager() {
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [nickname, setNickname] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [role, setRole] = useState<Participant["role"]>("GUEST");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editing, setEditing] = useState<Participant | null>(null);

  async function loadParticipants() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/creator/participants");
      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "Не удалось загрузить участников");
        return;
      }

      setParticipants(result.participants);
    } catch {
      setError("Ошибка соединения с сервером");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadParticipants();
  }, []);

  async function addParticipant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/creator/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname,
          avatar_url: avatarUrl,
          role,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "Не удалось добавить участника");
        return;
      }

      setParticipants((current) => [result.participant, ...current]);
      setNickname("");
      setAvatarUrl("");
      setRole("GUEST");
      setSuccess("Участник успешно добавлен!");
    } catch {
      setError("Ошибка соединения с сервером");
    } finally {
      setSaving(false);
    }
  }

  function startEditing(participant: Participant) {
    setEditing({ ...participant });
    setError("");
    setSuccess("");
  }

  async function saveParticipant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;

    setSaving(true);
    setError("");

    try {
      const response = await fetch(
        `/api/creator/participants/${editing.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nickname: editing.nickname,
            avatar_url: editing.avatar_url,
            role: editing.role,
            status: editing.status,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "Не удалось сохранить изменения");
        return;
      }

      setParticipants((current) =>
        current.map((item) =>
          item.id === editing.id ? result.participant : item
        )
      );

      setEditing(null);
      setSuccess("Изменения сохранены!");
    } catch {
      setError("Ошибка соединения с сервером");
    } finally {
      setSaving(false);
    }
  }

  async function deleteParticipant(participant: Participant) {
    if (
      !window.confirm(
        `Удалить участника ${participant.nickname}? Это действие нельзя отменить.`
      )
    ) {
      return;
    }

    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        `/api/creator/participants/${participant.id}`,
        { method: "DELETE" }
      );

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "Не удалось удалить участника");
        return;
      }

      setParticipants((current) =>
        current.filter((item) => item.id !== participant.id)
      );

      if (editing?.id === participant.id) {
        setEditing(null);
      }

      setSuccess("Участник удалён.");
    } catch {
      setError("Ошибка соединения с сервером");
    }
  }

  const roleLabels: Record<string, string> = {
    CREATOR: "Организатор",
    SUPPORT: "Помощник",
    GUEST: "Участник",
  };

  const statusLabels: Record<string, string> = {
    invited: "Приглашён",
    pending: "Ожидает одобрения",
    approved: "Допущен",
    rejected: "Отклонён",
    removed: "Удалён",
  };

  const inputClass =
    "w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-white outline-none focus:border-[#c8aa77]";

  return (
    <section className="mt-8 grid gap-8 lg:grid-cols-[360px_1fr]">
      <div className="space-y-6">
        <form
          onSubmit={addParticipant}
          className="h-fit rounded-2xl border border-[#c8aa77]/30 bg-[#24151d]/80 p-6"
        >
          <h2 className="mb-6 text-xl font-semibold">Новый участник</h2>

          <label className="mb-2 block text-sm text-white/65">Никнейм</label>
          <input
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={30}
            required
            placeholder="Например, G3DO"
            className={`${inputClass} mb-5`}
          />

          <label className="mb-2 block text-sm text-white/65">
            Ссылка на аватар
          </label>
          <input
            type="url"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="https://..."
            className={`${inputClass} mb-5`}
          />

          <label className="mb-2 block text-sm text-white/65">Роль</label>
          <select
            value={role}
            onChange={(e) =>
              setRole(e.target.value as Participant["role"])
            }
            className={`${inputClass} mb-6`}
          >
            <option value="GUEST">Участник</option>
            <option value="SUPPORT">Помощник</option>
            <option value="CREATOR">Организатор</option>
          </select>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-[#c8aa77] px-4 py-3 font-semibold text-[#1b1115] hover:bg-[#dfc18d] disabled:opacity-50"
          >
            {saving ? "ДОБАВЛЕНИЕ..." : "ДОБАВИТЬ УЧАСТНИКА"}
          </button>
        </form>

        {editing && (
          <form
            onSubmit={saveParticipant}
            className="rounded-2xl border border-[#c8aa77]/40 bg-[#24151d]/80 p-6"
          >
            <h2 className="mb-6 text-xl font-semibold">
              Редактирование профиля
            </h2>

            <label className="mb-2 block text-sm text-white/65">
              Никнейм
            </label>
            <input
              value={editing.nickname}
              onChange={(e) =>
                setEditing({ ...editing, nickname: e.target.value })
              }
              maxLength={30}
              required
              className={`${inputClass} mb-5`}
            />

            <label className="mb-2 block text-sm text-white/65">
              Ссылка на аватар
            </label>
            <input
              value={editing.avatar_url || ""}
              onChange={(e) =>
                setEditing({ ...editing, avatar_url: e.target.value || null })
              }
              className={`${inputClass} mb-5`}
            />

            <label className="mb-2 block text-sm text-white/65">Роль</label>
            <select
              value={editing.role}
              onChange={(e) =>
                setEditing({
                  ...editing,
                  role: e.target.value as Participant["role"],
                })
              }
              className={`${inputClass} mb-5`}
            >
              <option value="GUEST">Участник</option>
              <option value="SUPPORT">Помощник</option>
            </select>

            <label className="mb-2 block text-sm text-white/65">Статус</label>
            <select
              value={editing.status}
              onChange={(e) =>
                setEditing({ ...editing, status: e.target.value })
              }
              className={`${inputClass} mb-6`}
            >
              <option value="invited">Приглашён</option>
              <option value="pending">Ожидает одобрения</option>
              <option value="approved">Допущен</option>
              <option value="rejected">Отклонён</option>
              <option value="removed">Удалён</option>
            </select>

            <button
              type="submit"
              disabled={saving}
              className="mb-3 w-full rounded-xl bg-[#c8aa77] px-4 py-3 font-semibold text-[#1b1115] disabled:opacity-50"
            >
              {saving ? "СОХРАНЕНИЕ..." : "СОХРАНИТЬ"}
            </button>

            <button
              type="button"
              onClick={() => setEditing(null)}
              className="w-full rounded-xl border border-white/15 px-4 py-3 text-white/70 hover:bg-white/5"
            >
              ОТМЕНА
            </button>
          </form>
        )}
      </div>

      <div className="rounded-2xl border border-[#c8aa77]/30 bg-[#24151d]/70 p-6">
        <div className="mb-6 flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Участники</h2>
          <button
            onClick={loadParticipants}
            disabled={loading}
            className="rounded-lg border border-white/15 px-3 py-2 text-sm text-white/70 hover:bg-white/5"
          >
            Обновить
          </button>
        </div>

        {error && <p className="mb-4 text-sm text-red-400">{error}</p>}
        {success && <p className="mb-4 text-sm text-green-400">{success}</p>}

        {loading ? (
          <p className="text-white/50">Загружаем участников...</p>
        ) : participants.length === 0 ? (
          <p className="text-white/50">Пока участников нет.</p>
        ) : (
          <div className="space-y-3">
            {participants.map((participant) => (
              <div
                key={participant.id}
                className="flex flex-wrap items-center gap-4 rounded-xl border border-white/10 bg-black/20 p-4"
              >
                {participant.avatar_url ? (
                  <img
                    src={participant.avatar_url}
                    alt=""
                    className="h-12 w-12 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#c8aa77]/15 text-lg text-[#c8aa77]">
                    {participant.nickname.slice(0, 1).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{participant.nickname}</p>
                  <p className="mt-1 text-xs text-white/45">
                    {roleLabels[participant.role]} ·{" "}
                    {statusLabels[participant.status] || participant.status}
                  </p>
                </div>

                {participant.role !== "CREATOR" && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => startEditing(participant)}
                      className="rounded-lg border border-[#c8aa77]/40 px-3 py-2 text-xs text-[#c8aa77] hover:bg-[#c8aa77]/10"
                    >
                      Изменить
                    </button>

                    <button
                      onClick={() => deleteParticipant(participant)}
                      className="rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-400 hover:bg-red-400/10"
                    >
                      Удалить
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
