
"use client";

import { useEffect, useState } from "react";

type JoinRequest = {
  id: string;
  status: string;
  requested_at: string;
  participant: {
    id: string;
    nickname: string;
    avatar_url: string | null;
    role: string;
    status: string;
  };
};

export default function JoinRequestsManager() {
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function loadRequests() {
    try {
      const response = await fetch("/api/creator/join-requests");
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось загрузить заявки");
      }

      setRequests(data.requests || []);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Произошла ошибка"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRequests();
  }, []);

  async function reviewRequest(
    id: string,
    decision: "approved" | "rejected"
  ) {
    setProcessing(id);
    setMessage("");

    try {
      const response = await fetch(
        `/api/creator/join-requests/${id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ decision }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось обработать заявку");
      }

      setRequests((current) =>
        current.filter((request) => request.id !== id)
      );

      setMessage(data.message || "Заявка обработана");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Произошла ошибка"
      );
    } finally {
      setProcessing(null);
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-[#c8aa77]/30 bg-[#24151d]/70 p-6">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-medium">
            Заявки на вступление
          </h2>
          <p className="mt-1 text-sm text-white/50">
            Рассматривай запросы гостей на участие.
          </p>
        </div>

        <span className="rounded-full border border-[#c8aa77]/30 px-3 py-1 text-sm text-[#c8aa77]">
          {requests.length}
        </span>
      </div>

      {loading ? (
        <p className="text-sm text-white/50">
          Загружаем заявки...
        </p>
      ) : requests.length === 0 ? (
        <p className="rounded-xl bg-black/20 p-5 text-center text-sm text-white/50">
          Пока нет новых заявок.
        </p>
      ) : (
        <div className="space-y-4">
          {requests.map((request) => (
            <div
              key={request.id}
              className="flex flex-col gap-4 rounded-xl border border-white/10 bg-black/20 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-center gap-3">
                {request.participant.avatar_url ? (
                  <img
                    src={request.participant.avatar_url}
                    alt=""
                    className="h-12 w-12 rounded-full border border-[#c8aa77]/40 object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#3b2530] text-lg text-[#c8aa77]">
                    {request.participant.nickname.charAt(0).toUpperCase()}
                  </div>
                )}

                <div>
                  <p className="font-medium">
                    {request.participant.nickname}
                  </p>
                  <p className="mt-1 text-xs text-white/40">
                    Заявка от{" "}
                    {new Date(request.requested_at).toLocaleString("ru-RU")}
                  </p>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() =>
                    reviewRequest(request.id, "approved")
                  }
                  disabled={processing !== null}
                  className="flex-1 rounded-lg bg-[#c8aa77] px-4 py-2 text-sm font-medium text-[#160d12] transition hover:bg-[#dfc18d] disabled:opacity-50 sm:flex-none"
                >
                  {processing === request.id ? "..." : "Одобрить"}
                </button>

                <button
                  onClick={() =>
                    reviewRequest(request.id, "rejected")
                  }
                  disabled={processing !== null}
                  className="flex-1 rounded-lg border border-red-400/30 px-4 py-2 text-sm text-red-300 transition hover:bg-red-400/10 disabled:opacity-50 sm:flex-none"
                >
                  Отклонить
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {message && (
        <p className="mt-4 text-sm text-[#c8aa77]">
          {message}
        </p>
      )}
    </section>
  );
}
