
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Participant = {
  id: string;
  nickname: string;
  avatar_url: string | null;
  status: string;
};

type InvitationResponse = {
  valid: boolean;
  error?: string;
  participant?: Participant;
};

type SessionResponse = {
  success?: boolean;
  message?: string;
  error?: string;
  sessionToken?: string;
};

export default function InvitePage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  const [sending, setSending] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function validateInvitation() {
      try {
        const invitationToken = new URLSearchParams(
          window.location.search
        ).get("token");

        if (!invitationToken) {
          const sessionToken = sessionStorage.getItem("guest_session_token");

          if (sessionToken) {
            const guestResponse = await fetch("/api/guest/me", {
              cache: "no-store",
              headers: {
                "x-guest-session": sessionToken,
              },
            });

            if (guestResponse.ok) {
              router.replace("/room");
              return;
            }

            sessionStorage.removeItem("guest_session_token");
          }

          setError("В ссылке отсутствует код приглашения.");
          return;
        }

        setToken(invitationToken);

        const response = await fetch(
          `/api/invitations/validate?token=${encodeURIComponent(invitationToken)}`,
          { cache: "no-store" }
        );

        const data: InvitationResponse = await response.json();

        if (!response.ok || !data.valid || !data.participant) {
          setError(data.error || "Приглашение недействительно.");
          return;
        }

        if (data.participant.status === "approved") {
          const enterResponse = await fetch("/api/invitations/request", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ token: invitationToken }),
          });

          const enterData: SessionResponse = await enterResponse.json();

          if (!enterResponse.ok || !enterData.sessionToken) {
            setError(
              enterData.error || "Не удалось восстановить доступ."
            );
            return;
          }

          sessionStorage.setItem(
            "guest_session_token",
            enterData.sessionToken
          );

          router.replace("/room");
          return;
        }

        setParticipant(data.participant);
      } catch {
        setError("Не удалось проверить приглашение. Попробуй позже.");
      } finally {
        setLoading(false);
      }
    }

    validateInvitation();
  }, [router]);

  async function sendRequest() {
    if (!token || sending || requestSent) return;

    setSending(true);
    setMessage("");

    try {
      const response = await fetch("/api/invitations/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token }),
      });

      const data: SessionResponse = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось отправить заявку");
      }

      if (!data.sessionToken) {
        throw new Error("Сервер не выдал токен доступа. Попробуй ещё раз.");
      }

      sessionStorage.setItem(
        "guest_session_token",
        data.sessionToken
      );

      setRequestSent(true);
      setMessage(
        data.message ||
          "Заявка отправлена. Дождись подтверждения организатора."
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Произошла ошибка"
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#10090d] px-5 py-12 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(112,38,62,0.28),_transparent_65%)]" />

      <div className="relative w-full max-w-lg rounded-3xl border border-[#c8aa77]/30 bg-[#24151d]/80 p-8 text-center shadow-2xl backdrop-blur-xl sm:p-12">
        <p className="mb-5 text-xs tracking-[0.35em] text-[#c8aa77]">
          PRIVATE PARTY · 2027
        </p>

        <h1 className="text-4xl font-semibold tracking-wide sm:text-5xl">
          NEW YEAR
          <span className="mt-2 block text-[#c8aa77]">PARTY</span>
        </h1>

        <div className="mx-auto my-7 h-px w-20 bg-[#c8aa77]/50" />

        <p className="mb-8 text-sm text-white/60">
          Начнём новый год вместе.
        </p>

        {loading ? (
          <div className="py-8">
            <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-[#c8aa77]/30 border-t-[#c8aa77]" />
            <p className="text-sm text-white/60">
              Проверяем приглашение...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-400/20 bg-red-400/5 p-5">
            <p className="mb-2 text-lg font-medium text-red-300">
              Не удалось войти
            </p>
            <p className="text-sm text-white/60">{error}</p>
          </div>
        ) : participant ? (
          <div>
            <p className="mb-5 text-sm text-white/60">
              Это приглашение подготовлено специально для тебя.
            </p>

            {participant.avatar_url ? (
              <img
                src={participant.avatar_url}
                alt="Аватар участника"
                className="mx-auto mb-5 h-28 w-28 rounded-full border-2 border-[#c8aa77]/60 object-cover"
              />
            ) : (
              <div className="mx-auto mb-5 flex h-28 w-28 items-center justify-center rounded-full border-2 border-[#c8aa77]/60 bg-[#3b2530] text-4xl text-[#c8aa77]">
                {participant.nickname.charAt(0).toUpperCase()}
              </div>
            )}

            <p className="mb-2 text-xs tracking-[0.2em] text-[#c8aa77]">
              ТВОЙ НИКНЕЙМ
            </p>

            <h2 className="mb-6 text-3xl font-semibold">
              {participant.nickname}
            </h2>

            <div className="rounded-xl border border-[#c8aa77]/20 bg-black/20 p-5">
              <p className="text-sm leading-6 text-white/70">
                Ты получил приглашение на NEW YEAR PARTY.
                Совсем скоро здесь начнётся наша новогодняя история.
              </p>
            </div>

            {requestSent ? (
              <div className="mt-6 rounded-xl border border-green-400/30 bg-green-400/5 p-4">
                <p className="font-medium text-green-300">
                  Заявка отправлена!
                </p>
                <p className="mt-2 text-sm text-white/60">
                  Теперь осталось дождаться подтверждения организатора.
                </p>
              </div>
            ) : (
              <button
                onClick={sendRequest}
                disabled={sending}
                className="mt-6 w-full rounded-xl bg-[#c8aa77] px-6 py-4 font-semibold text-[#160d12] transition hover:bg-[#dfc18d] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? "Отправляем..." : "Отправить заявку"}
              </button>
            )}

            {message && !requestSent && (
              <p className="mt-4 text-sm text-red-300">{message}</p>
            )}

            <p className="mt-5 text-xs text-white/40">
              После отправки заявки организатор рассмотрит её и примет решение.
            </p>
          </div>
        ) : null}

        <p className="mt-10 text-[10px] tracking-[0.3em] text-white/30">
          31 ДЕКАБРЯ 2026 · 2027
        </p>
      </div>
    </main>
  );
}
