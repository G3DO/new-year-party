
"use client";

import { useCallback, useEffect, useState } from "react";

type PendingAnswer = {
  id: string;
  answer: string;
  created_at: string;
  participant_id: string;
  question: {
    id: string;
    question: string;
    points: number;
    round_number: number;
  } | null;
  participant: {
    id: string;
    nickname: string;
    avatar_url: string | null;
  } | null;
};

type Props = {
  sessionId: string;
  reviewerId: string;
};

function getAuthHeaders(): Record<string, string> {
  const token = sessionStorage.getItem("guest_session_token");

  if (!token) return {};

  return {
    "x-guest-session": token,
  };
}

export default function AnswerReviewPanel({
  sessionId,
  reviewerId,
}: Props) {
  const [answers, setAnswers] = useState<PendingAnswer[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAnswers = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/challenge/answers/pending?sessionId=${encodeURIComponent(sessionId)}`,
        {
          cache: "no-store",
          headers: getAuthHeaders(),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось загрузить ответы.");
      }

      setAnswers(data.answers ?? []);
      setError("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка загрузки ответов."
      );
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadAnswers();

    const interval = window.setInterval(() => {
      void loadAnswers();
    }, 3000);

    return () => window.clearInterval(interval);
  }, [loadAnswers]);

  async function reviewAnswer(
    answerId: string,
    decision: "approve" | "reject"
  ) {
    if (actionId) return;

    setActionId(answerId);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/challenge/answers/review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ answerId, decision }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось проверить ответ.");
      }

      setAnswers((current) =>
        current.filter((answer) => answer.id !== answerId)
      );

      setNotice(
        decision === "approve"
          ? "Ответ засчитан. Баллы начислены."
          : "Ответ отклонён."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка проверки ответа."
      );
    } finally {
      setActionId("");
      void loadAnswers();
    }
  }

  const visibleAnswers = answers.filter(
    (answer) => answer.participant_id !== reviewerId
  );

  return (
    <section className="mt-8 rounded-3xl border border-amber-200/20 bg-white/[0.035] p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.25em] text-amber-200/60">
            CREATOR · SUPPORT
          </p>
          <h3 className="mt-3 font-serif text-2xl text-amber-100">
            Проверка ответов
          </h3>
        </div>

        <span className="rounded-full border border-amber-200/20 bg-amber-200/[0.06] px-4 py-2 text-xs text-amber-100">
          Ожидают: {visibleAnswers.length}
        </span>
      </div>

      {notice && (
        <p className="mt-5 rounded-xl border border-emerald-300/20 bg-emerald-300/[0.06] p-4 text-sm text-emerald-200">
          {notice}
        </p>
      )}

      {error && (
        <p className="mt-5 rounded-xl border border-red-300/20 bg-red-300/[0.06] p-4 text-sm text-red-200">
          {error}
        </p>
      )}

      {loading ? (
        <p className="mt-6 text-sm text-white/40">
          Загружаем ответы...
        </p>
      ) : visibleAnswers.length === 0 ? (
        <p className="mt-6 text-sm text-white/40">
          Пока нет ответов, ожидающих проверки.
        </p>
      ) : (
        <div className="mt-6 space-y-4">
          {visibleAnswers.map((item) => {
            const isBusy = actionId === item.id;

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-white/10 bg-black/20 p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-amber-100">
                    {item.participant?.nickname ?? "Участник"}
                  </p>

                  <p className="text-xs text-white/35">
                    Раунд {item.question?.round_number ?? "—"} ·{" "}
                    {item.question?.points ?? 0} баллов
                  </p>
                </div>

                <p className="mt-4 text-xs leading-relaxed text-white/45">
                  {item.question?.question ?? "Вопрос не найден"}
                </p>

                <div className="mt-3 rounded-xl border border-amber-200/15 bg-amber-200/[0.05] p-4">
                  <p className="text-[10px] tracking-[0.2em] text-amber-200/50">
                    ОТВЕТ УЧАСТНИКА
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-white/90">
                    {item.answer}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    onClick={() =>
                      void reviewAnswer(item.id, "approve")
                    }
                    disabled={Boolean(actionId)}
                    className="rounded-full border border-emerald-300/30 bg-emerald-300/[0.08] px-5 py-3 text-xs tracking-[0.12em] text-emerald-200 transition hover:bg-emerald-300/[0.16] disabled:cursor-wait disabled:opacity-40"
                  >
                    {isBusy ? "ОБРАБОТКА..." : "ЗАСЧИТАТЬ"}
                  </button>

                  <button
                    onClick={() =>
                      void reviewAnswer(item.id, "reject")
                    }
                    disabled={Boolean(actionId)}
                    className="rounded-full border border-red-300/20 px-5 py-3 text-xs tracking-[0.12em] text-red-200/70 transition hover:bg-red-300/[0.08] disabled:cursor-wait disabled:opacity-40"
                  >
                    {isBusy ? "ОБРАБОТКА..." : "ОТКЛОНИТЬ"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
