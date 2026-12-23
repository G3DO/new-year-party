
"use client";

import { useEffect, useState } from "react";

type Participant = {
  id: string;
  nickname: string;
  role: string;
  status: string;
};

type Invitation = {
  id: string;
  participant_id: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
  participants: { nickname: string } | { nickname: string }[] | null;
};

export default function InvitationsManager() {
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [participantId, setParticipantId] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const [newUrl, setNewUrl] = useState("");

  async function loadData() {
    setLoading(true);

    try {
      const [participantsResponse, invitationsResponse] = await Promise.all([
        fetch("/api/creator/participants"),
        fetch("/api/creator/invitations"),
      ]);

      if (!participantsResponse.ok || !invitationsResponse.ok) {
        throw new Error("Не удалось загрузить данные");
      }

      const participantsData = await participantsResponse.json();
      const invitationsData = await invitationsResponse.json();

      setParticipants(
        (participantsData.participants || []).filter(
          (item: Participant) =>
            item.role !== "CREATOR" &&
            item.status !== "removed" &&
            item.status !== "rejected"
        )
      );

      setInvitations(invitationsData.invitations || []);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Ошибка загрузки"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function createInvitation() {
    if (!participantId) {
      setMessage("Сначала выбери участника");
      return;
    }

    setCreating(true);
    setMessage("");
    setNewUrl("");

    try {
      const response = await fetch("/api/creator/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantId }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось создать приглашение");
      }

      setNewUrl(data.url);
      setMessage("Приглашение создано!");
      await loadData();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Ошибка создания"
      );
    } finally {
      setCreating(false);
    }
  }

  async function copyInvitation(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Ссылка скопирована!");
    } catch {
      setMessage("Не удалось скопировать ссылку");
    }
  }

  async function revokeInvitation(id: string) {
    if (!window.confirm("Отозвать это приглашение?")) return;

    try {
      const response = await fetch(`/api/creator/invitations/${id}`, {
        method: "DELETE",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось отозвать приглашение");
      }

      setMessage("Приглашение отозвано");
      setNewUrl("");
      await loadData();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Ошибка отзыва"
      );
    }
  }

  function getNickname(invitation: Invitation) {
    const participant = invitation.participants;
    if (!participant) return "Участник удалён";

    return Array.isArray(participant)
      ? participant[0]?.nickname || "Участник"
      : participant.nickname;
  }

  function getStatus(invitation: Invitation) {
    if (invitation.revoked_at) return "Отозвано";
    if (new Date(invitation.expires_at).getTime() < Date.now()) {
      return "Истекло";
    }
    return "Активно";
  }

  return (
    <section className="mt-8 rounded-2xl border border-[#c8aa77]/30 bg-[#24151d]/70 p-6">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-medium">Приглашения</h2>
          <p className="mt-1 text-sm text-white/55">
            Персональные ссылки для участников вечеринки.
          </p>
        </div>

        <button
          onClick={loadData}
          className="rounded-lg border border-[#c8aa77]/40 px-4 py-2 text-sm text-[#e2c99d] hover:bg-white/5"
        >
          Обновить
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <select
          value={participantId}
          onChange={(event) => setParticipantId(event.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#160d12] px-4 py-3 text-white"
        >
          <option value="">Выбери участника</option>
          {participants.map((participant) => (
            <option key={participant.id} value={participant.id}>
              {participant.nickname}
            </option>
          ))}
        </select>

        <button
          onClick={createInvitation}
          disabled={creating || !participantId}
          className="rounded-lg bg-[#c8aa77] px-5 py-3 font-medium text-[#160d12] disabled:opacity-40"
        >
          {creating ? "Создание..." : "Создать ссылку"}
        </button>
      </div>

      {message && (
        <p className="mt-4 text-sm text-[#e2c99d]">{message}</p>
      )}

      {newUrl && (
        <div className="mt-4 rounded-xl border border-[#c8aa77]/30 bg-black/20 p-4">
          <p className="mb-2 text-sm text-white/60">
            Новая ссылка приглашения:
          </p>
          <p className="mb-3 break-all text-sm text-white">{newUrl}</p>
          <button
            onClick={() => copyInvitation(newUrl)}
            className="rounded-lg border border-[#c8aa77]/50 px-4 py-2 text-sm text-[#e2c99d]"
          >
            Скопировать ссылку
          </button>
        </div>
      )}

      <div className="mt-8">
        <h3 className="mb-4 text-lg font-medium">Выданные приглашения</h3>

        {loading ? (
          <p className="text-sm text-white/50">Загрузка...</p>
        ) : invitations.length === 0 ? (
          <p className="text-sm text-white/50">
            Пока приглашений нет.
          </p>
        ) : (
          <div className="space-y-3">
            {invitations.map((invitation) => {
              const status = getStatus(invitation);

              return (
                <div
                  key={invitation.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-medium">{getNickname(invitation)}</p>
                    <p className="mt-1 text-xs text-white/50">
                      Действует до:{" "}
                      {new Date(invitation.expires_at).toLocaleString("ru-RU")}
                    </p>
                    <p
                      className={`mt-2 text-sm ${
                        status === "Активно"
                          ? "text-green-400"
                          : "text-white/40"
                      }`}
                    >
                      {status}
                    </p>
                  </div>

                  {status === "Активно" && (
                    <button
                      onClick={() => revokeInvitation(invitation.id)}
                      className="rounded-lg border border-red-400/30 px-4 py-2 text-sm text-red-300 hover:bg-red-400/10"
                    >
                      Отозвать
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
