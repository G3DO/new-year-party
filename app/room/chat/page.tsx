
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Participant = {
  id: string;
  nickname: string;
  avatar_url: string | null;
};

type Reaction = {
  reaction: string;
  count: number;
  liked_by_me: boolean;
  liked_by: string[];
};

type Message = {
  id: string;
  content: string;
  created_at: string;
  deleted_at: string | null;
  participant_id: string;
  reply_to_id: string | null;
  reactions: Reaction[];
  participants:
    | {
        nickname: string;
        avatar_url: string | null;
      }
    | {
        nickname: string;
        avatar_url: string | null;
      }[]
    | null;
};

type PendingReaction = {
  liked: boolean;
  nickname: string;
};

const availableReactions = ["❤️", "😁", "🔥", "👍", "🥂", "👀"];

export default function ChatPage() {
  const router = useRouter();

  const [participant, setParticipant] = useState<Participant | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [content, setContent] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [likingIds, setLikingIds] = useState<string[]>([]);

  const bottomRef = useRef<HTMLDivElement>(null);
  const loadRequestRef = useRef(0);

  const pendingReactionsRef = useRef<Map<string, PendingReaction>>(
    new Map()
  );

  const getSessionHeaders = useCallback((): HeadersInit => {
    const sessionToken = sessionStorage.getItem("guest_session_token");

    return sessionToken
      ? { "x-guest-session": sessionToken }
      : {};
  }, []);

  const loadMessages = useCallback(async () => {
    const requestId = ++loadRequestRef.current;

    try {
      const sessionToken = sessionStorage.getItem("guest_session_token");

      if (!sessionToken) {
        router.replace("/invite");
        return;
      }

      const response = await fetch("/api/chat/messages", {
        cache: "no-store",
        headers: getSessionHeaders(),
      });

      if (requestId !== loadRequestRef.current) return;

      if (response.status === 401) {
        sessionStorage.removeItem("guest_session_token");
        router.replace("/invite");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Не удалось загрузить сообщения");
        return;
      }

      const serverMessages: Message[] = data.messages || [];

      const synchronizedMessages = serverMessages.map((message) => {
        let updatedReactions = [...(message.reactions || [])];

        for (const [key, pending] of pendingReactionsRef.current.entries()) {
          const separator = key.lastIndexOf(":");
          const messageId = key.slice(0, separator);
          const emoji = key.slice(separator + 1);

          if (messageId !== message.id) continue;

          const serverReaction = updatedReactions.find(
            (item) => item.reaction === emoji
          );

          const serverLiked = serverReaction?.liked_by_me || false;

          if (serverLiked === pending.liked) {
            pendingReactionsRef.current.delete(key);
            continue;
          }

          if (pending.liked) {
            if (serverReaction) {
              updatedReactions = updatedReactions.map((item) =>
                item.reaction === emoji
                  ? {
                      ...item,
                      liked_by_me: true,
                      liked_by: item.liked_by.includes(pending.nickname)
                        ? item.liked_by
                        : [...item.liked_by, pending.nickname],
                      count: item.count + 1,
                    }
                  : item
              );
            } else {
              updatedReactions.push({
                reaction: emoji,
                count: 1,
                liked_by_me: true,
                liked_by: [pending.nickname],
              });
            }
          } else {
            updatedReactions = updatedReactions
              .map((item) =>
                item.reaction === emoji
                  ? {
                      ...item,
                      liked_by_me: false,
                      liked_by: item.liked_by.filter(
                        (name) => name !== pending.nickname
                      ),
                      count: Math.max(0, item.count - 1),
                    }
                  : item
              )
              .filter((item) => item.count > 0);
          }
        }

        return {
          ...message,
          reactions: updatedReactions,
        };
      });

      if (requestId !== loadRequestRef.current) return;

      setMessages(synchronizedMessages);
      setError("");
    } catch {
      if (requestId === loadRequestRef.current) {
        setError("Не удалось подключиться к чату");
      }
    } finally {
      if (requestId === loadRequestRef.current) {
        setLoading(false);
      }
    }
  }, [getSessionHeaders, router]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const sessionToken = sessionStorage.getItem("guest_session_token");

        if (!sessionToken) {
          router.replace("/invite");
          return;
        }

        const response = await fetch("/api/guest/me", {
          cache: "no-store",
          headers: {
            "x-guest-session": sessionToken,
          },
        });

        if (!active) return;

        if (response.status === 401) {
          sessionStorage.removeItem("guest_session_token");
          router.replace("/invite");
          return;
        }

        if (!response.ok) {
          throw new Error("Не удалось проверить доступ");
        }

        const data = await response.json();

        if (!active) return;

        setParticipant(data.participant);
        await loadMessages();
      } catch (error) {
        console.error(error);

        if (active) {
          setError("Не удалось проверить доступ к чату");
          setLoading(false);
        }
      }
    }

    initialize();

    const interval = setInterval(() => {
      if (active) loadMessages();
    }, 3000);

    return () => {
      active = false;
      clearInterval(interval);
      loadRequestRef.current++;
    };
  }, [loadMessages, router]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();

    const text = content.trim();

    if (!text || sending) return;

    setSending(true);
    setError("");

    try {
      const response = await fetch("/api/chat/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getSessionHeaders(),
        },
        body: JSON.stringify({
          content: text,
          reply_to_id: replyTo?.id || null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Не удалось отправить сообщение");
        return;
      }

      setContent("");
      setReplyTo(null);
      await loadMessages();
    } catch {
      setError("Ошибка отправки сообщения");
    } finally {
      setSending(false);
    }
  }

  async function toggleReaction(message: Message, emoji: string) {
    const reactionKey = `${message.id}:${emoji}`;

    if (likingIds.includes(reactionKey) || message.deleted_at) return;

    const existing = message.reactions.find(
      (item) => item.reaction === emoji
    );

    const liked = !existing?.liked_by_me;
    const nickname = participant?.nickname || "Вы";

    pendingReactionsRef.current.set(reactionKey, {
      liked,
      nickname,
    });

    setLikingIds((current) => [...current, reactionKey]);

    setMessages((current) =>
      current.map((item) => {
        if (item.id !== message.id) return item;

        const currentReaction = item.reactions.find(
          (reaction) => reaction.reaction === emoji
        );

        let updatedReactions = [...item.reactions];

        if (liked) {
          if (currentReaction) {
            updatedReactions = updatedReactions.map((reaction) =>
              reaction.reaction === emoji
                ? {
                    ...reaction,
                    count: reaction.count + 1,
                    liked_by_me: true,
                    liked_by: reaction.liked_by.includes(nickname)
                      ? reaction.liked_by
                      : [...reaction.liked_by, nickname],
                  }
                : reaction
            );
          } else {
            updatedReactions.push({
              reaction: emoji,
              count: 1,
              liked_by_me: true,
              liked_by: [nickname],
            });
          }
        } else {
          updatedReactions = updatedReactions
            .map((reaction) =>
              reaction.reaction === emoji
                ? {
                    ...reaction,
                    count: Math.max(0, reaction.count - 1),
                    liked_by_me: false,
                    liked_by: reaction.liked_by.filter(
                      (name) => name !== nickname
                    ),
                  }
                : reaction
            )
            .filter((reaction) => reaction.count > 0);
        }

        return {
          ...item,
          reactions: updatedReactions,
        };
      })
    );

    try {
      const response = await fetch("/api/chat/likes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getSessionHeaders(),
        },
        body: JSON.stringify({
          message_id: message.id,
          reaction: emoji,
          liked,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        pendingReactionsRef.current.delete(reactionKey);
        setError(data.error || "Не удалось обновить реакцию");
        await loadMessages();
        return;
      }

      setError("");
    } catch {
      pendingReactionsRef.current.delete(reactionKey);
      setError("Ошибка обновления реакции");
      await loadMessages();
    } finally {
      setLikingIds((current) =>
        current.filter((id) => id !== reactionKey)
      );
    }
  }

  async function deleteMessage(id: string) {
    if (!confirm("Удалить это сообщение?")) return;

    try {
      const response = await fetch(`/api/chat/messages/${id}`, {
        method: "DELETE",
        headers: getSessionHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Не удалось удалить сообщение");
        return;
      }

      await loadMessages();
    } catch {
      setError("Ошибка удаления сообщения");
    }
  }

  function getAuthor(message: Message) {
    const author = Array.isArray(message.participants)
      ? message.participants[0]
      : message.participants;

    return author?.nickname || "Участник";
  }

  function getReply(message: Message) {
    return messages.find((item) => item.id === message.reply_to_id);
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#10090d] bg-[url('/images/new-year-bg.png')] bg-cover bg-center bg-fixed px-4 py-6 text-white sm:px-6">
      <div className="pointer-events-none fixed inset-0 bg-[#10090d]/55" />

      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,#54233355,transparent_65%)]" />

      <div className="relative mx-auto flex min-h-[90vh] max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#c8aa77]/40 bg-[#21151d]/75 shadow-2xl backdrop-blur-md">
        <header className="border-b border-[#a98754]/30 bg-[#24151d]/40 p-5 sm:p-6">
          <button
            onClick={() => router.push("/room")}
            className="mb-5 text-sm text-[#d8bd91] transition hover:text-white"
          >
            ← Назад в комнату
          </button>

          <div className="text-xs tracking-[0.3em] text-[#c5a675]">
            PRIVATE PARTY · 2027
          </div>

          <h1 className="mt-2 text-3xl font-semibold tracking-wide">
            Общий чат
          </h1>

          <p className="mt-2 text-sm text-white/55">
            {participant
              ? `Вы вошли как ${participant.nickname}`
              : "Загрузка профиля..."}
          </p>
        </header>

        <section className="flex-1 space-y-4 overflow-y-auto bg-black/10 p-4 sm:p-6">
          {loading && (
            <p className="py-10 text-center text-white/50">
              Загружаем сообщения...
            </p>
          )}

          {!loading && messages.length === 0 && (
            <div className="py-16 text-center">
              <div className="text-4xl">🥂</div>

              <p className="mt-4 text-white/70">
                Здесь пока тихо. Начните общение!
              </p>
            </div>
          )}

          {messages.map((message) => {
            const own = message.participant_id === participant?.id;
            const reply = getReply(message);

            // Сортировка по количеству реакций: от большего к меньшему.
            // При равном количестве сохраняется исходный порядок.
            const sortedReactions = [...message.reactions].sort(
              (a, b) => b.count - a.count
            );

            return (
              <article
                key={message.id}
                className={`flex ${
                  own ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl border p-3 shadow-lg backdrop-blur-sm sm:max-w-[78%] ${
                    own
                      ? "border-[#b99a69]/40 bg-[#60452f]/55"
                      : "border-white/10 bg-[#21151d]/75"
                  }`}
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#e2c89d]">
                      {own ? "Вы" : getAuthor(message)}
                    </span>

                    <span className="text-[11px] text-white/35">
                      {new Date(message.created_at).toLocaleTimeString(
                        "ru-RU",
                        {
                          hour: "2-digit",
                          minute: "2-digit",
                        }
                      )}
                    </span>
                  </div>

                  {reply && (
                    <div className="mb-2 rounded-lg border-l-2 border-[#c5a675] bg-black/25 px-3 py-2 text-xs text-white/55">
                      Ответ на {getAuthor(reply)}:{" "}
                      {reply.deleted_at
                        ? "Сообщение удалено"
                        : reply.content}
                    </div>
                  )}

                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {message.deleted_at ? (
                      <span className="italic text-white/40">
                        Сообщение удалено
                      </span>
                    ) : (
                      message.content
                    )}
                  </p>

                  {!message.deleted_at && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {sortedReactions.map((reaction) => {
                          const reactionKey = `${message.id}:${reaction.reaction}`;

                          return (
                            <button
                              key={reaction.reaction}
                              type="button"
                              onClick={() =>
                                toggleReaction(message, reaction.reaction)
                              }
                              disabled={likingIds.includes(reactionKey)}
                              title={
                                reaction.liked_by.length > 0
                                  ? reaction.liked_by.join(", ")
                                  : "Поставить реакцию"
                              }
                              aria-label={`${reaction.reaction}: ${reaction.liked_by.join(", ")}`}
                              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition disabled:opacity-50 ${
                                reaction.liked_by_me
                                  ? "border-[#d7b77e]/60 bg-[#b18b58]/25 text-[#f0d4a0]"
                                  : "border-white/10 bg-white/[0.05] text-white/70 hover:border-[#c5a675]/50 hover:bg-white/10"
                              }`}
                            >
                              <span className="text-sm">
                                {reaction.reaction}
                              </span>
                              <span>{reaction.count}</span>
                            </button>
                          );
                        })}

                        <div className="group relative">
                          <button
                            type="button"
                            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-sm text-white/45 transition hover:border-[#c5a675]/50 hover:text-[#e4c995]"
                            aria-label="Добавить реакцию"
                          >
                            +
                          </button>

                          <div className="invisible absolute bottom-full left-0 z-20 mb-2 flex gap-1 rounded-xl border border-[#c8aa77]/30 bg-[#21151d] p-2 opacity-0 shadow-xl transition group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
                            {availableReactions.map((emoji) => {
                              const existing = message.reactions.find(
                                (item) => item.reaction === emoji
                              );

                              const reactionKey = `${message.id}:${emoji}`;

                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() =>
                                    toggleReaction(message, emoji)
                                  }
                                  disabled={likingIds.includes(reactionKey)}
                                  title={
                                    existing?.liked_by_me
                                      ? "Убрать реакцию"
                                      : `Поставить ${emoji}`
                                  }
                                  className={`rounded-lg px-1.5 py-1 text-lg transition hover:scale-125 hover:bg-white/10 disabled:opacity-40 ${
                                    existing?.liked_by_me
                                      ? "bg-[#b18b58]/20"
                                      : ""
                                  }`}
                                >
                                  {emoji}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-xs">
                        <button
                          onClick={() => setReplyTo(message)}
                          className="text-[#d8bd91] transition hover:text-white"
                        >
                          Ответить
                        </button>

                        {own && (
                          <button
                            onClick={() => deleteMessage(message.id)}
                            className="text-red-300/70 transition hover:text-red-200"
                          >
                            Удалить
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}

          <div ref={bottomRef} />
        </section>

        {error && (
          <p className="px-5 pb-2 text-sm text-red-300">
            {error}
          </p>
        )}

        <form
          onSubmit={sendMessage}
          className="border-t border-[#a98754]/30 bg-[#160e13]/65 p-4 backdrop-blur-md sm:p-5"
        >
          {replyTo && (
            <div className="mb-3 flex items-center justify-between rounded-xl border border-[#c5a675]/20 bg-white/[0.06] px-3 py-2 text-sm">
              <span className="truncate text-white/65">
                Ответ: {getAuthor(replyTo)} — {replyTo.content}
              </span>

              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="ml-3 text-[#d8bd91]"
              >
                ✕
              </button>
            </div>
          )}

          <div className="flex items-end gap-2">
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendMessage(event);
                }
              }}
              placeholder="Написать сообщение..."
              maxLength={2000}
              rows={2}
              className="min-h-12 flex-1 resize-none rounded-2xl border border-white/10 bg-white/[0.07] px-4 py-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-[#c5a675]/60"
            />

            <button
              type="submit"
              disabled={!content.trim() || sending}
              className="rounded-2xl bg-[#b18b58] px-5 py-3 text-sm font-semibold text-[#1b1110] transition hover:bg-[#d0ad78] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {sending ? "..." : "Отправить"}
            </button>
          </div>

          <p className="mt-2 text-[11px] text-white/30">
            Enter — отправить · Shift + Enter — новая строка
          </p>
        </form>
      </div>
    </main>
  );
}
