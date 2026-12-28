
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";

type Participant = {
  id: string;
  nickname: string;
  avatar_url: string | null;
  role?: string;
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

type PollVoter = {
  id: string;
  nickname: string;
  avatarUrl: string | null;
};

type PollOption = {
  id: string;
  text: string;
  position: number;
  votes: number;
  voters: PollVoter[];
};

type Poll = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  question: string;
  createdAt: string;
  closedAt: string | null;
  isAuthor: boolean;
  myVote: string | null;
  totalVotes: number;
  options: PollOption[];
};

type PendingReaction = {
  liked: boolean;
  nickname: string;
};

type ReactionMenu = {
  messageId: string;
  left: number;
  top: number;
};

const availableReactions = ["❤️", "😁", "🔥", "👍", "🥂", "👀"];

export default function ChatPage() {
  const router = useRouter();

  const [participant, setParticipant] = useState<Participant | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [content, setContent] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [likingIds, setLikingIds] = useState<string[]>([]);
  const [openReactionMenu, setOpenReactionMenu] =
    useState<ReactionMenu | null>(null);

  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [creatingPoll, setCreatingPoll] = useState(false);
  const [votingPollIds, setVotingPollIds] = useState<string[]>([]);
  const [closingPollIds, setClosingPollIds] = useState<string[]>([]);

  const chatScrollRef = useRef<HTMLElement>(null);
  const loadRequestRef = useRef(0);
  const shouldScrollToBottomRef = useRef(false);
  const isCreatorRef = useRef(false);

  const pendingReactionsRef = useRef<Map<string, PendingReaction>>(
    new Map()
  );

  const getSessionHeaders = useCallback((): HeadersInit => {
    if (isCreatorRef.current) {
      return {};
    }

    const sessionToken = sessionStorage.getItem("guest_session_token");

    return sessionToken
      ? { "x-guest-session": sessionToken }
      : {};
  }, []);

  const loadMessages = useCallback(async () => {
    const requestId = ++loadRequestRef.current;

    try {
      const response = await fetch("/api/chat/messages", {
        cache: "no-store",
        credentials: "same-origin",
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

  const loadPolls = useCallback(async () => {
    try {
      const response = await fetch("/api/chat/polls", {
        cache: "no-store",
        credentials: "same-origin",
        headers: getSessionHeaders(),
      });

      if (response.status === 401) {
        sessionStorage.removeItem("guest_session_token");
        router.replace("/invite");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Не удалось загрузить опросы");
        return;
      }

      setPolls(data.polls || []);
    } catch {
      setError("Не удалось обновить опросы");
    }
  }, [getSessionHeaders, router]);

  useEffect(() => {
    let active = true;
    let interval: ReturnType<typeof setInterval> | null = null;

    async function initialize() {
      try {
        const sessionToken = sessionStorage.getItem(
          "guest_session_token"
        );

        let response: Response;

        if (sessionToken) {
          response = await fetch("/api/guest/me", {
            cache: "no-store",
            credentials: "same-origin",
            headers: {
              "x-guest-session": sessionToken,
            },
          });
        } else {
          response = await fetch("/api/guest/me", {
            cache: "no-store",
            credentials: "same-origin",
          });
        }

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

        const currentParticipant: Participant = data.participant;

        isCreatorRef.current =
          currentParticipant.role === "CREATOR";

        setParticipant(currentParticipant);

        await Promise.all([loadMessages(), loadPolls()]);

        if (!active) return;

        interval = setInterval(() => {
          if (active) {
            loadMessages();
            loadPolls();
          }
        }, 3000);
      } catch (error) {
        console.error(error);

        if (active) {
          setError("Не удалось проверить доступ к чату");
          setLoading(false);
        }
      }
    }

    initialize();

    return () => {
      active = false;

      if (interval) {
        clearInterval(interval);
      }

      loadRequestRef.current++;
    };
  }, [loadMessages, loadPolls, router]);

  useEffect(() => {
    if (!shouldScrollToBottomRef.current) return;

    shouldScrollToBottomRef.current = false;

    requestAnimationFrame(() => {
      const container = chatScrollRef.current;

      if (container) {
        container.scrollTo({
          top: container.scrollHeight,
          behavior: "smooth",
        });
      }
    });
  }, [messages, polls]);

  useEffect(() => {
    if (!openReactionMenu && !showPollModal) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenReactionMenu(null);
        setShowPollModal(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openReactionMenu, showPollModal]);

  function toggleReactionMenu(
    event: React.MouseEvent<HTMLButtonElement>,
    messageId: string
  ) {
    if (openReactionMenu?.messageId === messageId) {
      setOpenReactionMenu(null);
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();

    const menuWidth = 240;
    const menuHeight = 48;
    const margin = 12;

    const left = Math.max(
      margin,
      Math.min(rect.left, window.innerWidth - menuWidth - margin)
    );

    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openAbove =
      spaceAbove >= menuHeight + 8 || spaceAbove >= spaceBelow;

    let top = openAbove
      ? rect.top - menuHeight - 8
      : rect.bottom + 8;

    top = Math.max(
      8,
      Math.min(top, window.innerHeight - menuHeight - 8)
    );

    setOpenReactionMenu({
      messageId,
      left,
      top,
    });
  }

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();

    const text = content.trim();

    if (!text || sending) return;

    setSending(true);
    setError("");

    try {
      const response = await fetch("/api/chat/messages", {
        method: "POST",
        credentials: "same-origin",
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

      shouldScrollToBottomRef.current = true;

      setContent("");
      setReplyTo(null);

      await loadMessages();
    } catch {
      setError("Ошибка отправки сообщения");
    } finally {
      setSending(false);
    }
  }

  async function createPoll(event: React.FormEvent) {
    event.preventDefault();

    const question = pollQuestion.trim();
    const options = pollOptions.map((option) => option.trim());

    if (creatingPoll) return;

    if (!question || question.length > 200) {
      setError("Вопрос должен содержать от 1 до 200 символов");
      return;
    }

    if (
      options.length < 2 ||
      options.length > 6 ||
      options.some((option) => !option || option.length > 120)
    ) {
      setError("Заполни от 2 до 6 вариантов ответа");
      return;
    }

    if (
      new Set(options.map((option) => option.toLocaleLowerCase("ru"))).size !==
      options.length
    ) {
      setError("Варианты ответа не должны повторяться");
      return;
    }

    setCreatingPoll(true);
    setError("");

    try {
      const response = await fetch("/api/chat/polls", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...getSessionHeaders(),
        },
        body: JSON.stringify({ question, options }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Не удалось создать опрос");
        return;
      }

      setShowPollModal(false);
      setPollQuestion("");
      setPollOptions(["", ""]);
      shouldScrollToBottomRef.current = true;

      await loadPolls();
    } catch {
      setError("Ошибка создания опроса");
    } finally {
      setCreatingPoll(false);
    }
  }

  function addPollOption() {
    setPollOptions((current) =>
      current.length < 6 ? [...current, ""] : current
    );
  }

  function removePollOption(index: number) {
    setPollOptions((current) =>
      current.length > 2
        ? current.filter((_, optionIndex) => optionIndex !== index)
        : current
    );
  }

  function updatePollOption(index: number, value: string) {
    setPollOptions((current) =>
      current.map((option, optionIndex) =>
        optionIndex === index ? value : option
      )
    );
  }

  async function voteInPoll(poll: Poll, optionId: string) {
    if (
      poll.closedAt ||
      poll.myVote ||
      votingPollIds.includes(poll.id)
    ) {
      return;
    }

    setVotingPollIds((current) => [...current, poll.id]);
    setError("");

    try {
      const response = await fetch("/api/chat/polls/vote", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...getSessionHeaders(),
        },
        body: JSON.stringify({
          pollId: poll.id,
          optionId,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Не удалось сохранить голос");
        await loadPolls();
        return;
      }

      await loadPolls();
    } catch {
      setError("Ошибка голосования");
    } finally {
      setVotingPollIds((current) =>
        current.filter((id) => id !== poll.id)
      );
    }
  }

  async function closePoll(poll: Poll) {
    if (!poll.isAuthor || poll.closedAt || closingPollIds.includes(poll.id)) {
      return;
    }

    if (!confirm("Завершить этот опрос? После этого голосовать будет нельзя.")) {
      return;
    }

    setClosingPollIds((current) => [...current, poll.id]);
    setError("");

    try {
      const response = await fetch("/api/chat/polls/close", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...getSessionHeaders(),
        },
        body: JSON.stringify({ pollId: poll.id }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Не удалось завершить опрос");
        await loadPolls();
        return;
      }

      await loadPolls();
    } catch {
      setError("Ошибка завершения опроса");
    } finally {
      setClosingPollIds((current) =>
        current.filter((id) => id !== poll.id)
      );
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
        credentials: "same-origin",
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
        credentials: "same-origin",
        headers: getSessionHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Не удалось удалить сообщение");
        return;
      }

      setOpenReactionMenu(null);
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

  function getAuthorAvatar(message: Message) {
    const author = Array.isArray(message.participants)
      ? message.participants[0]
      : message.participants;

    return author?.avatar_url || null;
  }

  function getReply(message: Message) {
    return messages.find((item) => item.id === message.reply_to_id);
  }

  const activeMenuMessage = openReactionMenu
    ? messages.find(
        (message) => message.id === openReactionMenu.messageId
      )
    : null;

  const timeline = [
    ...messages.map((message) => ({
      type: "message" as const,
      item: message,
      timestamp: message.created_at,
    })),
    ...polls.map((poll) => ({
      type: "poll" as const,
      item: poll,
      timestamp: poll.createdAt,
    })),
  ].sort(
    (a, b) =>
      new Date(a.timestamp).getTime() -
      new Date(b.timestamp).getTime()
  );

  return (
    <main className="relative h-[100dvh] min-h-0 overflow-hidden bg-[#10090d] bg-[url('/images/new-year-bg.png')] bg-cover bg-center p-3 text-white sm:px-6 sm:py-6">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,#54233355,transparent_65%)]" />

      <div className="relative mx-auto flex h-full min-h-0 w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#c8aa77]/35 bg-gradient-to-b from-[#2b1a23]/90 via-[#21151d]/90 to-[#170e13]/95 shadow-2xl shadow-black/50 backdrop-blur-xl">
        <header className="relative z-10 shrink-0 border-b border-[#c8aa77]/20 bg-gradient-to-r from-[#39232b]/70 via-[#24151d]/60 to-[#39232b]/70 px-5 py-3 sm:px-7 sm:py-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-8 top-0 h-32 w-32 rounded-full bg-[#d6ad5b]/10 blur-[65px]"
          />

          <div className="relative">
            <button
              onClick={() => router.push("/room")}
              className="mb-3 inline-flex items-center gap-2 text-sm text-[#d8bd91]/75 transition hover:text-[#fff0d0]"
            >
              <span className="text-lg">←</span>
              <span>Назад в комнату</span>
            </button>

            <div className="flex flex-col gap-2">
              <h1 className="font-serif text-2xl font-medium tracking-wide text-[#fff0d0] drop-shadow-[0_2px_15px_rgba(214,173,91,0.12)] sm:text-3xl">
                Общий чат
              </h1>

              <div className="flex min-w-0 items-center justify-between gap-3">
                <p className="min-w-0 truncate text-xs tracking-wide text-white/45 sm:text-sm">
                  {participant
                    ? `Вы вошли как ${participant.nickname}`
                    : "Загрузка профиля..."}
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setShowPollModal(true);
                  }}
                  disabled={!participant}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#c8aa77]/40 bg-[#c8aa77]/[0.08] px-3 py-2 text-xs font-medium text-[#e4c995] shadow-[0_0_16px_rgba(200,170,119,0.05)] transition hover:border-[#e4c995]/70 hover:bg-[#c8aa77]/[0.16] hover:text-[#fff0d0] disabled:opacity-40"
                >
                  <span className="text-sm">▤</span>
                  <span>Опрос</span>
                </button>
              </div>
            </div>
          </div>
        </header>

        <section
          ref={chatScrollRef}
          className="min-h-0 min-w-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-6"
        >
          {loading && (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="mb-4 text-3xl text-[#c8aa77]">✦</div>
              <p className="text-sm text-white/45">
                Загружаем сообщения...
              </p>
            </div>
          )}

          {!loading && timeline.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full border border-[#c8aa77]/25 bg-[#c8aa77]/[0.07] text-4xl shadow-[0_0_40px_rgba(200,170,119,0.08)]">
                🥂
              </div>

              <p className="mt-6 font-serif text-xl text-[#f0dfc1]">
                Вечер начинается!
              </p>

              <p className="mt-2 max-w-xs text-sm leading-6 text-white/45">
                Здесь пока тихо. Напиши первое сообщение или создай первый опрос.
              </p>
            </div>
          )}

          {timeline.map((entry) => {
            if (entry.type === "poll") {
              const poll = entry.item;
              const closed = Boolean(poll.closedAt);
              const voted = Boolean(poll.myVote);
              const canVote = !closed && !voted;
              const isVoting = votingPollIds.includes(poll.id);
              const isClosing = closingPollIds.includes(poll.id);

              return (
                <article
                  key={`poll-${poll.id}`}
                  className="mx-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-[#c8aa77]/35 bg-gradient-to-br from-[#3b2930]/95 via-[#2b1c24]/95 to-[#21151d]/95 shadow-lg shadow-black/20"
                >
                  <div className="border-b border-[#c8aa77]/20 bg-[#c8aa77]/[0.06] px-4 py-3 sm:px-5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#e4c995]">
                        <span className="text-base">▤</span>
                        <span>ОПРОС</span>
                      </div>

                      <span
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${
                          closed
                            ? "border-white/10 bg-white/[0.05] text-white/45"
                            : "border-[#c8aa77]/35 bg-[#c8aa77]/[0.08] text-[#e4c995]"
                        }`}
                      >
                        {closed ? "Завершён" : "Идёт голосование"}
                      </span>
                    </div>

                    <p className="mt-2 text-xs text-white/40">
                      {poll.authorName} ·{" "}
                      {new Date(poll.createdAt).toLocaleTimeString(
                        "ru-RU",
                        {
                          hour: "2-digit",
                          minute: "2-digit",
                        }
                      )}
                    </p>
                  </div>

                  <div className="p-4 sm:p-5">
                    <h2 className="mb-4 break-words font-serif text-lg leading-relaxed text-[#fff0d0] sm:text-xl">
                      {poll.question}
                    </h2>

                    <div className="space-y-3">
                      {poll.options.map((option) => {
                        const selected = poll.myVote === option.id;

                        const percentage =
                          poll.totalVotes > 0
                            ? Math.round(
                                (option.votes / poll.totalVotes) * 100
                              )
                            : 0;

                        return (
                          <div key={option.id}>
                            <button
                              key={option.id}
                              type="button"
                              onClick={() => voteInPoll(poll, option.id)}
                              disabled={!canVote || isVoting}
                              className={`relative block w-full overflow-hidden rounded-xl border text-left transition ${
                                selected
                                  ? "border-[#d7b77e]/65 bg-[#c8aa77]/[0.12]"
                                  : "border-white/10 bg-black/15"
                              } ${
                                canVote
                                  ? "cursor-pointer hover:border-[#c8aa77]/50 hover:bg-white/[0.05]"
                                  : "cursor-default"
                              }`}
                            >
                              {closed && (
                                <div
                                  className="absolute inset-y-0 left-0 bg-[#c8aa77]/[0.13] transition-all"
                                  style={{ width: `${percentage}%` }}
                                />
                              )}

                              <div className="relative flex items-center justify-between gap-3 px-3.5 py-3">
                                <span className="flex min-w-0 items-center gap-2.5 text-sm text-white/85">
                                  <span
                                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                      selected
                                        ? "border-[#e4c995] bg-[#c8aa77]"
                                        : "border-white/30"
                                    }`}
                                  >
                                    {selected && (
                                      <span className="h-1.5 w-1.5 rounded-full bg-[#21151d]" />
                                    )}
                                  </span>

                                  <span className="break-words">
                                    {option.text}
                                  </span>
                                </span>

                                <span className="shrink-0 text-xs font-semibold tabular-nums text-[#e4c995]">
                                  {option.votes}
                                  {closed ? ` · ${percentage}%` : ""}
                                </span>
                              </div>
                            </button>

                            {option.voters && option.voters.length > 0 && (
                              <div className="mt-2 flex flex-wrap items-center gap-2 px-2">
                                {option.voters.map((voter) => (
                                  <div
                                    key={voter.id}
                                    title={voter.nickname}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-[#c8aa77]/20 bg-[#c8aa77]/[0.06] py-1 pl-1 pr-2.5"
                                  >
                                    <div className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#c8aa77]/30 bg-[#49312b] text-[10px] font-medium text-[#e4c995]">
                                      {voter.avatarUrl ? (
                                        <img
                                          src={voter.avatarUrl}
                                          alt={voter.nickname}
                                          className="h-full w-full object-cover"
                                        />
                                      ) : (
                                        voter.nickname.charAt(0).toUpperCase()
                                      )}
                                    </div>

                                    <span className="max-w-[120px] truncate text-[11px] text-white/65">
                                      {voter.nickname}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-white/40">
                        {closed
                          ? `Всего голосов: ${poll.totalVotes}`
                          : voted
                            ? "Ваш голос принят"
                            : isVoting
                              ? "Сохраняем голос..."
                              : "Выбери один вариант"}
                      </div>

                      {poll.isAuthor && !closed && (
                        <button
                          type="button"
                          onClick={() => closePoll(poll)}
                          disabled={isClosing}
                          className="rounded-lg border border-red-300/20 px-3 py-2 text-xs text-red-200/75 transition hover:border-red-300/40 hover:bg-red-300/[0.06] hover:text-red-100 disabled:opacity-40"
                        >
                          {isClosing ? "Завершение..." : "Завершить опрос"}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            }

            const message = entry.item;
            const own = message.participant_id === participant?.id;
            const reply = getReply(message);
            const avatar = own
              ? participant?.avatar_url
              : getAuthorAvatar(message);

            const sortedReactions = [...message.reactions].sort(
              (a, b) => b.count - a.count
            );

            return (
              <article
                key={`message-${message.id}`}
                className={`flex min-w-0 items-end gap-2.5 ${
                  own ? "justify-end" : "justify-start"
                }`}
              >
                {!own && (
                  <div className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#c8aa77]/25 bg-[#3b2630] text-sm font-medium text-[#e4c995] shadow-md">
                    {avatar ? (
                      <img
                        src={avatar}
                        alt={getAuthor(message)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      getAuthor(message).charAt(0).toUpperCase()
                    )}
                  </div>
                )}

                <div
                  className={`min-w-0 max-w-[82%] overflow-hidden rounded-2xl border p-3.5 shadow-lg backdrop-blur-md sm:max-w-[76%] ${
                    own
                      ? "rounded-br-md border-[#c8aa77]/35 bg-gradient-to-br from-[#634631]/75 to-[#39252a]/90"
                      : "rounded-bl-md border-white/[0.09] bg-gradient-to-br from-[#35232c]/90 to-[#21151d]/90"
                  }`}
                >
                  <div className="mb-2 flex min-w-0 items-baseline gap-2">
                    <span className="min-w-0 break-words text-sm font-semibold text-[#e4c995]">
                      {own ? "Вы" : getAuthor(message)}
                    </span>

                    <span className="shrink-0 text-[10px] leading-5 text-white/35">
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
                    <div className="mb-3 min-w-0 break-words rounded-lg border-l-2 border-[#c5a675]/70 bg-black/20 px-3 py-2 text-xs text-white/55">
                      Ответ на {getAuthor(reply)}:{" "}
                      {reply.deleted_at
                        ? "Сообщение удалено"
                        : reply.content}
                    </div>
                  )}

                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-white/90">
                    {message.deleted_at ? (
                      <span className="italic text-white/40">
                        Сообщение удалено
                      </span>
                    ) : (
                      message.content
                    )}
                  </p>

                  {!message.deleted_at && (
                    <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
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

                        <button
                          type="button"
                          onClick={(event) =>
                            toggleReactionMenu(event, message.id)
                          }
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-sm text-white/45 transition hover:border-[#c5a675]/50 hover:text-[#e4c995]"
                          aria-label="Добавить реакцию"
                          aria-expanded={
                            openReactionMenu?.messageId === message.id
                          }
                        >
                          +
                        </button>
                      </div>

                      <div className="flex shrink-0 items-center gap-3 text-xs">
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

                {own && (
                  <div className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#c8aa77]/35 bg-[#4b342a] text-sm font-medium text-[#f0d4a0] shadow-md">
                    {avatar ? (
                      <img
                        src={avatar}
                        alt={participant?.nickname || "Вы"}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      (participant?.nickname || "В").charAt(0).toUpperCase()
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>

        <div className="relative z-10 shrink-0 border-t border-[#c8aa77]/25 bg-[#1b1118] shadow-[0_-16px_40px_rgba(0,0,0,0.4)]">
          {error && (
            <p className="px-5 pt-3 text-sm text-red-300">
              {error}
            </p>
          )}

          <form onSubmit={sendMessage} className="px-4 pt-4 pb-16 sm:p-5">
            {replyTo && (
              <div className="mb-3 flex min-w-0 items-center justify-between rounded-xl border border-[#c5a675]/25 bg-[#c8aa77]/[0.07] px-3 py-2.5 text-sm">
                <span className="min-w-0 truncate text-white/65">
                  Ответ: {getAuthor(replyTo)} — {replyTo.content}
                </span>

                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="ml-3 shrink-0 text-[#d8bd91] transition hover:text-white"
                  aria-label="Отменить ответ"
                >
                  ✕
                </button>
              </div>
            )}

            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_112px] items-stretch gap-2">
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
                className="min-h-[72px] w-full min-w-0 resize-none rounded-2xl border border-[#c8aa77]/20 bg-white/[0.055] px-4 py-3 text-base text-white outline-none transition placeholder:text-white/30 focus:border-[#c5a675]/60 focus:bg-white/[0.08]"
              />

              <button
                type="submit"
                disabled={!content.trim() || sending}
                className="flex min-h-[72px] w-full min-w-0 items-center justify-center whitespace-nowrap rounded-2xl border border-[#e4c995]/30 bg-gradient-to-b from-[#d1ad78] to-[#a9824f] px-3 py-3 text-sm font-semibold text-[#1b1110] text-center shadow-[0_4px_18px_rgba(177,139,88,0.15)] transition-all hover:from-[#e2c18f] hover:to-[#bd9864] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sending ? "..." : "Отправить"}
              </button>
            </div>
          </form>
        </div>
      </div>

      {showPollModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setShowPollModal(false);
              }
            }}
          >
            <div className="my-auto w-full max-w-lg overflow-hidden rounded-3xl border border-[#c8aa77]/40 bg-gradient-to-b from-[#35232c] to-[#1b1118] shadow-2xl shadow-black/60">
              <div className="flex items-center justify-between border-b border-[#c8aa77]/20 px-5 py-4 sm:px-6">
                <div>
                  <p className="font-serif text-xl text-[#fff0d0]">
                    Новый опрос
                  </p>
                  <p className="mt-1 text-xs text-white/40">
                    Узнай мнение всей компании
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPollModal(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-white/50 transition hover:border-[#c8aa77]/40 hover:text-white"
                  aria-label="Закрыть"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={createPoll} className="space-y-5 p-5 sm:p-6">
                <div>
                  <label className="mb-2 block text-sm text-[#e4c995]">
                    Вопрос
                  </label>

                  <textarea
                    value={pollQuestion}
                    onChange={(event) =>
                      setPollQuestion(event.target.value)
                    }
                    placeholder="Например: Во сколько начинаем?"
                    maxLength={200}
                    rows={3}
                    autoFocus
                    className="w-full resize-none rounded-xl border border-[#c8aa77]/25 bg-black/20 px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/30 focus:border-[#c8aa77]/65"
                  />

                  <p className="mt-1 text-right text-[10px] text-white/30">
                    {pollQuestion.length}/200
                  </p>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <label className="text-sm text-[#e4c995]">
                      Варианты ответа
                    </label>

                    <span className="text-[10px] text-white/35">
                      {pollOptions.length} из 6
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {pollOptions.map((option, index) => (
                      <div
                        key={index}
                        className="flex items-center gap-2"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#c8aa77]/20 bg-[#c8aa77]/[0.07] text-xs text-[#d8bd91]">
                          {index + 1}
                        </span>

                        <input
                          value={option}
                          onChange={(event) =>
                            updatePollOption(index, event.target.value)
                          }
                          placeholder={`Вариант ${index + 1}`}
                          maxLength={120}
                          className="min-w-0 flex-1 rounded-xl border border-[#c8aa77]/20 bg-black/20 px-3 py-3 text-sm text-white outline-none transition placeholder:text-white/30 focus:border-[#c8aa77]/60"
                        />

                        {pollOptions.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removePollOption(index)}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/35 transition hover:bg-red-300/10 hover:text-red-200"
                            aria-label="Удалить вариант"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {pollOptions.length < 6 && (
                    <button
                      type="button"
                      onClick={addPollOption}
                      className="mt-3 rounded-lg border border-dashed border-[#c8aa77]/30 px-3 py-2 text-xs text-[#d8bd91]/75 transition hover:border-[#c8aa77]/60 hover:text-[#fff0d0]"
                    >
                      + Добавить вариант
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-[#c8aa77]/15 bg-[#c8aa77]/[0.05] px-3 py-3 text-xs leading-relaxed text-white/45">
                  Каждый участник сможет проголосовать один раз. Изменить голос после отправки нельзя. Имена проголосовавших видны всем сразу, а проценты результатов — после завершения опроса.
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowPollModal(false)}
                    className="flex-1 rounded-xl border border-white/10 px-4 py-3 text-sm text-white/60 transition hover:bg-white/[0.05] hover:text-white"
                  >
                    Отмена
                  </button>

                  <button
                    type="submit"
                    disabled={
                      creatingPoll ||
                      !pollQuestion.trim() ||
                      pollOptions.some((option) => !option.trim())
                    }
                    className="flex-1 rounded-xl border border-[#e4c995]/30 bg-gradient-to-b from-[#d1ad78] to-[#a9824f] px-4 py-3 text-sm font-semibold text-[#1b1110] shadow-lg transition hover:from-[#e2c18f] hover:to-[#bd9864] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {creatingPoll ? "Создаём..." : "Создать опрос"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {typeof document !== "undefined" &&
        openReactionMenu &&
        activeMenuMessage &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[9998]"
              onClick={() => setOpenReactionMenu(null)}
            />

            <div
              className="fixed z-[9999] grid w-[240px] max-w-[calc(100vw-24px)] grid-cols-6 gap-1 rounded-xl border border-[#c8aa77]/40 bg-[#21151d] p-2 shadow-2xl"
              style={{
                left: openReactionMenu.left,
                top: openReactionMenu.top,
              }}
              onClick={(event) => event.stopPropagation()}
            >
              {availableReactions.map((emoji) => {
                const existing = activeMenuMessage.reactions.find(
                  (item) => item.reaction === emoji
                );

                const reactionKey = `${activeMenuMessage.id}:${emoji}`;

                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      toggleReaction(activeMenuMessage, emoji);
                      setOpenReactionMenu(null);
                    }}
                    disabled={likingIds.includes(reactionKey)}
                    title={
                      existing?.liked_by_me
                        ? "Убрать реакцию"
                        : `Поставить ${emoji}`
                    }
                    className={`flex h-8 w-8 items-center justify-center rounded-lg text-lg transition hover:scale-110 hover:bg-white/10 disabled:opacity-40 ${
                      existing?.liked_by_me
                        ? "bg-[#b18b58]/25"
                        : ""
                    }`}
                  >
                    {emoji}
                  </button>
                );
              })}
            </div>
          </>,
          document.body
        )}
    </main>
  );
}
