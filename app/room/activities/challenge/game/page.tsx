"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AnswerReviewPanel from "./AnswerReviewPanel";

type Session = {
  id: string;
  status: "waiting" | "active" | "finished";
  phase: "quiz" | "round_results" | "bonus_tasks" | "finished";
  current_round: number;
  current_question_index: number;
  question_started_at: string | null;
  question_ends_at: string | null;
  is_paused: boolean;
  paused_remaining_seconds: number | null;
};

type Question = {
  id: string;
  question: string;
  options: string[];
  points: number;
  round_number: number;
  question_type: "multiple_choice" | "free_response";
};

type Score = {
  participant_id: string;
  total_points: number;
  participant: {
    nickname: string;
    avatar_url: string | null;
  } | null;
};

type AnswerResult = {
  is_correct: boolean | null;
  points_earned: number | null;
  review_status: "pending" | "reviewed";
};

type SavedAnswer = {
  answer: string;
  is_correct: boolean | null;
  points_earned: number | null;
  review_status: "pending" | "reviewed";
};

type BonusTask = {
  id: string;
  session_id: string;
  task_number: number;
  task_text: string;
  points: number;
  participant_id: string | null;
  status: "pending" | "offered" | "refused" | "completed" | "skipped";
};

const QUESTION_DURATION_SECONDS = 20;
const REQUEST_TIMEOUT_MS = 8000;
const ADVANCE_CHECK_INTERVAL_MS = 250;

function getPointsLabel(points: number): string {
  const lastTwoDigits = Math.abs(points) % 100;
  const lastDigit = Math.abs(points) % 10;

  if (lastTwoDigits >= 11 && lastTwoDigits <= 14) {
    return "баллов";
  }

  if (lastDigit === 1) {
    return "балл";
  }

  if (lastDigit >= 2 && lastDigit <= 4) {
    return "балла";
  }

  return "баллов";
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<{ response: Response; data: any }> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });

    const data = await response.json();

    return { response, data };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export default function ChallengeGamePage() {
  const router = useRouter();

  const [session, setSession] = useState<Session | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [scores, setScores] = useState<Score[]>([]);
  const [bonusTasks, setBonusTasks] = useState<BonusTask[]>([]);
  const [participantId, setParticipantId] = useState("");
  const [selectedAnswer, setSelectedAnswer] = useState("");
  const [answerDraft, setAnswerDraft] = useState("");
  const [answerResult, setAnswerResult] = useState<AnswerResult | null>(null);
  const [answered, setAnswered] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [startingNextRound, setStartingNextRound] = useState(false);
  const [endingGame, setEndingGame] = useState(false);
  const [taskActionId, setTaskActionId] = useState("");
  const [pauseAction, setPauseAction] = useState<"pause" | "resume" | null>(
    null
  );
  const [timeLeft, setTimeLeft] = useState(QUESTION_DURATION_SECONDS);
  const [error, setError] = useState("");
  const [isHost, setIsHost] = useState(false);

  const advancingRef = useRef(false);
  const advanceRetryAfterRef = useRef(0);

  const currentQuestionIdRef = useRef("");
  const refreshInFlightRef = useRef(false);
  const refreshRequestedRef = useRef(false);
  const scoresInFlightRef = useRef(false);
  const bonusTasksInFlightRef = useRef(false);
  const mountedRef = useRef(false);

  const challengeJoinRef = useRef("");

  const serverOffsetRef = useRef(0);
  const timerSignatureRef = useRef("");

  const getAuthHeaders = useCallback((): Record<string, string> => {
    const guestToken = sessionStorage.getItem("guest_session_token");

    return guestToken ? { "x-guest-session": guestToken } : {};
  }, []);

  const calculateRemainingTime = useCallback(
    (currentSession: Session): number => {
      if (currentSession.is_paused) {
        return Math.max(
          0,
          Math.min(
            QUESTION_DURATION_SECONDS,
            currentSession.paused_remaining_seconds ?? 0
          )
        );
      }

      if (
        !currentSession.question_started_at ||
        !currentSession.question_ends_at
      ) {
        return 0;
      }

      const startedAt = new Date(
        currentSession.question_started_at
      ).getTime();

      const endsAt = new Date(
        currentSession.question_ends_at
      ).getTime();

      if (
        !Number.isFinite(startedAt) ||
        !Number.isFinite(endsAt) ||
        endsAt <= startedAt
      ) {
        return 0;
      }

      const duration = Math.min(
        QUESTION_DURATION_SECONDS,
        Math.max(0, (endsAt - startedAt) / 1000)
      );

      const estimatedServerNow = Date.now() + serverOffsetRef.current;
      const remaining = (endsAt - estimatedServerNow) / 1000;

      return Math.max(0, Math.min(duration, remaining));
    },
    []
  );

  const loadScores = useCallback(
    async (sessionId: string) => {
      if (scoresInFlightRef.current) return;

      scoresInFlightRef.current = true;

      try {
        const { response, data } = await fetchJsonWithTimeout(
          `/api/challenge/scores?sessionId=${sessionId}`,
          {
            cache: "no-store",
            headers: getAuthHeaders(),
          }
        );

        if (response.ok && mountedRef.current) {
          setScores(data.scores ?? []);
        }
      } catch (err) {
        console.error("SCORES LOAD ERROR:", err);
      } finally {
        scoresInFlightRef.current = false;
      }
    },
    [getAuthHeaders]
  );

  const loadBonusTasks = useCallback(
    async (sessionId: string) => {
      if (bonusTasksInFlightRef.current) return;

      bonusTasksInFlightRef.current = true;

      try {
        const { response, data } = await fetchJsonWithTimeout(
          `/api/challenge/bonus-tasks?sessionId=${sessionId}`,
          {
            cache: "no-store",
            headers: getAuthHeaders(),
          }
        );

        if (response.ok && mountedRef.current) {
          setBonusTasks(data.tasks ?? []);
        }
      } catch (err) {
        console.error("BONUS TASKS LOAD ERROR:", err);
      } finally {
        bonusTasksInFlightRef.current = false;
      }
    },
    [getAuthHeaders]
  );

  // Синхронизация игровой сессии и текущего вопроса.
  // Завершённая игра остаётся на финальном экране.
  const refreshGame = useCallback(async () => {
    if (refreshInFlightRef.current) {
      refreshRequestedRef.current = true;
      return;
    }

    refreshInFlightRef.current = true;

    try {
      const { response: sessionResponse, data: sessionData } =
        await fetchJsonWithTimeout("/api/challenge/session", {
          cache: "no-store",
          headers: getAuthHeaders(),
        });

      if (!sessionResponse.ok || !sessionData.session) {
        throw new Error("Игровая комната не найдена.");
      }

      const activeSession = sessionData.session as Session;

      // ВАЖНО:
      // Если игра завершена, не отправляем участника обратно в меню.
      // Остаёмся на странице финальных результатов.
      if (
        activeSession.status === "finished" ||
        activeSession.phase === "finished"
      ) {
        if (!mountedRef.current) return;

        setSession(activeSession);
        setCurrentQuestion(null);
        setSelectedAnswer("");
        setAnswerDraft("");
        setAnswerResult(null);
        setAnswered(false);
        setTimeLeft(0);

        currentQuestionIdRef.current = "";
        timerSignatureRef.current = "";

        void loadScores(activeSession.id);
        void loadBonusTasks(activeSession.id);

        return;
      }

      // Для остальных неактивных состояний сохраняем прежнее поведение.
      if (activeSession.status !== "active") {
        if (mountedRef.current) {
          router.replace("/room/activities/challenge");
        }
        return;
      }

      const requestStartedAt = Date.now();

      const { response: questionResponse, data: questionData } =
        await fetchJsonWithTimeout(
          `/api/challenge/questions?sessionId=${activeSession.id}`,
          {
            cache: "no-store",
            headers: getAuthHeaders(),
          }
        );

      const responseReceivedAt = Date.now();

      if (!questionResponse.ok) {
        throw new Error(
          questionData.error || "Не удалось загрузить текущий вопрос."
        );
      }

      if (
        typeof questionData.serverNow === "number" &&
        Number.isFinite(questionData.serverNow)
      ) {
        const requestMidpoint =
          (requestStartedAt + responseReceivedAt) / 2;

        serverOffsetRef.current =
          questionData.serverNow - requestMidpoint;
      }

      const syncedSession = questionData.session as Session;

      if (!mountedRef.current) return;

      setSession(syncedSession);
      setTotalQuestions(questionData.totalQuestions ?? 0);

      if (syncedSession.phase !== "quiz") {
        currentQuestionIdRef.current = "";
        timerSignatureRef.current = "";

        setCurrentQuestion(null);
        setSelectedAnswer("");
        setAnswerDraft("");
        setAnswerResult(null);
        setAnswered(false);
        setTimeLeft(0);

        void loadScores(activeSession.id);

        if (
          syncedSession.phase === "bonus_tasks" ||
          syncedSession.phase === "finished"
        ) {
          void loadBonusTasks(activeSession.id);
        }

        return;
      }

      const question = questionData.currentQuestion as Question | null;

      const isNewQuestion =
        question?.id !== currentQuestionIdRef.current;

      const timerSignature = [
        question?.id ?? "",
        syncedSession.question_started_at ?? "",
        syncedSession.question_ends_at ?? "",
        syncedSession.is_paused ? "paused" : "active",
        syncedSession.paused_remaining_seconds ?? "",
      ].join("|");

      const timerChanged =
        timerSignature !== timerSignatureRef.current;

      if (isNewQuestion) {
        currentQuestionIdRef.current = question?.id ?? "";

        setCurrentQuestion(question);
        setSelectedAnswer("");
        setAnswerDraft("");
        setAnswerResult(null);
        setAnswered(false);
      } else {
        setCurrentQuestion(question);
      }

      if (timerChanged) {
        timerSignatureRef.current = timerSignature;
        setTimeLeft(calculateRemainingTime(syncedSession));
      }

      if (questionData.hasAnswered && question) {
        const savedAnswer = questionData.answer as SavedAnswer | null;

        setAnswered(true);

        if (savedAnswer) {
          setSelectedAnswer(savedAnswer.answer);
          setAnswerDraft(savedAnswer.answer);
          setAnswerResult({
            is_correct: savedAnswer.is_correct,
            points_earned: savedAnswer.points_earned,
            review_status: savedAnswer.review_status,
          });
        }
      }

      void loadScores(activeSession.id);
    } catch (err) {
      if (mountedRef.current) {
        setError(
          err instanceof Error ? err.message : "Ошибка синхронизации игры."
        );
      }
    } finally {
      refreshInFlightRef.current = false;

      if (mountedRef.current) {
        setLoading(false);
      }

      if (refreshRequestedRef.current && mountedRef.current) {
        refreshRequestedRef.current = false;

        window.setTimeout(() => {
          if (mountedRef.current) {
            void refreshGame();
          }
        }, 0);
      }
    }
  }, [
    getAuthHeaders,
    loadScores,
    loadBonusTasks,
    router,
    calculateRemainingTime,
  ]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      try {
        const response = await fetch("/api/guest/me", {
          cache: "no-store",
          headers: getAuthHeaders(),
        });

        const data = await response.json();

        if (!response.ok || !data.participant) {
          router.replace("/room");
          return;
        }

        if (!cancelled) {
          setIsHost(
            ["CREATOR", "SUPPORT"].includes(data.participant.role)
          );
          setParticipantId(data.participant.id);
        }
      } catch {
        if (!cancelled) {
          setError("Не удалось проверить доступ к игре.");
        }
      }
    }

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [router, getAuthHeaders]);

  // Фиксируем фактическое подключение участника к NEW YEAR CHALLENGE.
  useEffect(() => {
    if (
      !session ||
      session.status !== "active" ||
      !participantId
    ) {
      return;
    }

    const registrationKey = `${session.id}:${participantId}`;

    if (challengeJoinRef.current === registrationKey) {
      return;
    }

    let cancelled = false;
    let retryTimer: number | null = null;

    async function registerChallengePresence() {
      if (cancelled) return;

      try {
        const { response, data } = await fetchJsonWithTimeout(
          "/api/challenge/participants/join",
          {
            method: "POST",
            cache: "no-store",
            headers: {
              "Content-Type": "application/json",
              ...getAuthHeaders(),
            },
            body: JSON.stringify({
              sessionId: session!.id,
            }),
          }
        );

        if (!response.ok) {
          throw new Error(
            data.error || "Не удалось зафиксировать подключение к Challenge."
          );
        }

        if (cancelled) return;

        challengeJoinRef.current = registrationKey;

        console.log(
          "CHALLENGE PRESENCE REGISTERED:",
          data.alreadyRecorded ? "already recorded" : "new connection"
        );
      } catch (err) {
        if (cancelled) return;

        console.error("CHALLENGE PRESENCE ERROR:", err);

        retryTimer = window.setTimeout(() => {
          void registerChallengePresence();
        }, 3000);
      }
    }

    void registerChallengePresence();

    return () => {
      cancelled = true;

      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [session?.id, session?.status, participantId, getAuthHeaders]);

  // Периодическая синхронизация плюс обновление при возвращении на вкладку.
  useEffect(() => {
    void refreshGame();

    const interval = window.setInterval(() => {
      void refreshGame();
    }, 1000);

    const syncWhenVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshGame();
      }
    };

    const syncOnFocus = () => {
      void refreshGame();
    };

    document.addEventListener("visibilitychange", syncWhenVisible);
    window.addEventListener("focus", syncOnFocus);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", syncWhenVisible);
      window.removeEventListener("focus", syncOnFocus);
    };
  }, [refreshGame]);

  // Отображаемый таймер рассчитывается по абсолютному серверному времени.
  useEffect(() => {
    if (
      !session ||
      session.phase !== "quiz" ||
      !currentQuestion ||
      session.is_paused
    ) {
      return;
    }

    const updateTimer = () => {
      const remaining = calculateRemainingTime(session);

      setTimeLeft((previous) => {
        if (Math.abs(previous - remaining) < 0.02) {
          return previous;
        }

        return remaining;
      });
    };

    updateTimer();

    const interval = window.setInterval(updateTimer, 100);

    return () => {
      window.clearInterval(interval);
    };
  }, [
    session?.id,
    session?.phase,
    session?.is_paused,
    session?.question_started_at,
    session?.question_ends_at,
    session?.paused_remaining_seconds,
    currentQuestion?.id,
    calculateRemainingTime,
  ]);

  async function togglePause() {
    if (!session || !isHost || pauseAction) return;

    const action = session.is_paused ? "resume" : "pause";

    setPauseAction(action);
    setError("");

    try {
      const response = await fetch("/api/challenge/session/pause", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          sessionId: session.id,
          action,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось изменить состояние игры.");
      }

      const updatedSession = (data.session ?? data) as Session;

      setSession((previous) =>
        previous
          ? {
              ...previous,
              ...updatedSession,
            }
          : updatedSession
      );

      if (action === "pause") {
        timerSignatureRef.current = "";

        setTimeLeft(
          Math.max(
            0,
            Math.min(
              QUESTION_DURATION_SECONDS,
              updatedSession.paused_remaining_seconds ?? 0
            )
          )
        );
      }

      await refreshGame();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ошибка изменения состояния игры."
      );
    } finally {
      setPauseAction(null);
    }
  }

  const questionExpired = timeLeft <= 0;

  // Автоматический переход между вопросами.
  useEffect(() => {
    if (
      !session ||
      session.phase !== "quiz" ||
      session.is_paused ||
      !currentQuestion
    ) {
      return;
    }

    const activeSessionId = session.id;

    async function tryAdvanceQuestion() {
      if (!mountedRef.current) return;
      if (advancingRef.current) return;

      if (Date.now() < advanceRetryAfterRef.current) return;

      const remaining = calculateRemainingTime(session as Session);

      if (remaining > 0) return;

      advancingRef.current = true;

      try {
        const { response, data } = await fetchJsonWithTimeout(
          "/api/challenge/session/advance",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...getAuthHeaders(),
            },
            body: JSON.stringify({ sessionId: activeSessionId }),
          }
        );

        if (response.ok) {
          advanceRetryAfterRef.current = Date.now() + 1000;

          if (mountedRef.current) {
            setError("");
            await refreshGame();
          }

          return;
        }

        if (response.status === 409) {
          advanceRetryAfterRef.current = Date.now() + 1000;

          if (mountedRef.current) {
            await refreshGame();
          }

          return;
        }

        console.error("CHALLENGE ADVANCE ERROR:", data);

        advanceRetryAfterRef.current = Date.now() + 1500;

        if (mountedRef.current) {
          setError(
            data.error || "Не удалось переключить вопрос. Повторяем попытку..."
          );
        }
      } catch (err) {
        console.error("CHALLENGE ADVANCE REQUEST ERROR:", err);

        advanceRetryAfterRef.current = Date.now() + 1500;

        if (mountedRef.current) {
          setError("Связь с игрой прервалась. Повторяем синхронизацию...");
        }
      } finally {
        advancingRef.current = false;
      }
    }

    void tryAdvanceQuestion();

    const watchdog = window.setInterval(() => {
      void tryAdvanceQuestion();
    }, ADVANCE_CHECK_INTERVAL_MS);

    return () => {
      window.clearInterval(watchdog);
    };
  }, [
    session?.id,
    session?.phase,
    session?.is_paused,
    session?.current_round,
    session?.current_question_index,
    session?.question_started_at,
    session?.question_ends_at,
    session?.paused_remaining_seconds,
    currentQuestion?.id,
    calculateRemainingTime,
    refreshGame,
    getAuthHeaders,
  ]);

  async function submitAnswer(answer: string) {
    if (
      !session ||
      !currentQuestion ||
      session.is_paused ||
      answered ||
      sending ||
      timeLeft <= 0 ||
      !answer.trim()
    ) {
      return;
    }

    setSelectedAnswer(answer);
    setSending(true);
    setError("");

    try {
      const response = await fetch("/api/challenge/answers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          sessionId: session.id,
          questionId: currentQuestion.id,
          answer: answer.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось отправить ответ.");
      }

      const status =
        data.review_status === "pending" ? "pending" : "reviewed";

      setAnswerResult({
        is_correct: data.is_correct ?? null,
        points_earned: data.points_earned ?? null,
        review_status: status,
      });

      setAnswered(true);

      await loadScores(session.id);
    } catch (err) {
      setSelectedAnswer("");

      setError(
        err instanceof Error ? err.message : "Ошибка отправки ответа."
      );

      if (timeLeft <= 0) {
        void refreshGame();
      }
    } finally {
      setSending(false);
    }
  }

  async function startNextStage() {
    if (!session || !isHost || startingNextRound || endingGame) return;

    setStartingNextRound(true);
    setError("");

    try {
      const response = await fetch("/api/challenge/session/next-round", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ sessionId: session.id }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Не удалось запустить следующий этап."
        );
      }

      await refreshGame();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ошибка запуска следующего этапа."
      );
    } finally {
      setStartingNextRound(false);
    }
  }

  async function finishGame() {
    if (!session || !isHost || endingGame || startingNextRound) return;

    const confirmed = window.confirm(
      "Завершить NEW YEAR CHALLENGE досрочно? Все участники перейдут к финальным результатам."
    );

    if (!confirmed) return;

    setEndingGame(true);
    setError("");

    try {
      const response = await fetch("/api/challenge/session/finish", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          sessionId: session.id,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось завершить игру.");
      }

      await refreshGame();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ошибка досрочного завершения игры."
      );
    } finally {
      setEndingGame(false);
    }
  }

  async function handleBonusTask(
    task: BonusTask,
    action: "refuse" | "complete"
  ) {
    if (!session || taskActionId) return;

    setTaskActionId(task.id);
    setError("");

    try {
      const response = await fetch(`/api/challenge/bonus-tasks/${task.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ action }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось обновить задание.");
      }

      await loadBonusTasks(session.id);
      await loadScores(session.id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ошибка обработки бонусного задания."
      );
    } finally {
      setTaskActionId("");
    }
  }

  if (loading) {
    return (
      <main
        className="relative flex min-h-screen items-center justify-center bg-cover bg-center text-white"
        style={{
          backgroundImage:
            "linear-gradient(rgba(16, 9, 13, 0.72), rgba(16, 9, 13, 0.82)), url('/images/new-year-bg.png')",
          backgroundAttachment: "fixed",
        }}
      >
        <p className="text-xs tracking-[0.3em] text-amber-200/70">
          ПОДГОТОВКА К ИГРЕ...
        </p>
      </main>
    );
  }

  if (error && !session) {
    return (
      <main
        className="relative flex min-h-screen items-center justify-center bg-cover bg-center px-6 text-white"
        style={{
          backgroundImage:
            "linear-gradient(rgba(16, 9, 13, 0.75), rgba(16, 9, 13, 0.85)), url('/images/new-year-bg.png')",
          backgroundAttachment: "fixed",
        }}
      >
        <div className="max-w-md text-center">
          <p className="text-red-300">{error}</p>
          <button
            onClick={() => router.push("/room/activities/challenge")}
            className="mt-8 text-xs tracking-[0.2em] text-amber-200"
          >
            ВЕРНУТЬСЯ В КОМНАТУ
          </button>
        </div>
      </main>
    );
  }

  const isRoundResults = session?.phase === "round_results";
  const isBonusTasks = session?.phase === "bonus_tasks";
  const isFinished = session?.phase === "finished";
  const isPaused = session?.is_paused === true;

  const myBonusTasks = bonusTasks.filter(
    (task) =>
      task.participant_id === participantId && task.status === "offered"
  );

  const completedTasks = bonusTasks.filter(
    (task) => task.status === "completed"
  ).length;

  const skippedTasks = bonusTasks.filter(
    (task) => task.status === "skipped"
  ).length;

  const rankedScores = [...scores].sort(
    (a, b) => b.total_points - a.total_points
  );

  const winner = rankedScores[0];
  const secondPlace = rankedScores[1];
  const thirdPlace = rankedScores[2];

  return (
    <main
      className="relative min-h-screen overflow-hidden bg-cover bg-center bg-fixed px-5 py-8 text-white md:px-10"
      style={{
        backgroundImage:
          "linear-gradient(rgba(16, 9, 13, 0.76), rgba(16, 9, 13, 0.86)), url('/images/new-year-bg.png')",
        backgroundAttachment: "fixed",
      }}
    >
      <div className="pointer-events-none absolute inset-0 -z-0 bg-gradient-to-b from-[#10090d]/10 via-transparent to-[#10090d]/40" />

      <div className="relative z-10 mx-auto max-w-5xl">
        <header className="mb-12 flex items-center justify-between border-b border-white/10 pb-6">
          <div>
            <p className="text-[10px] tracking-[0.35em] text-amber-200/70">
              NEW YEAR PARTY · 2027
            </p>
            <h1 className="mt-2 font-serif text-2xl tracking-wider">
              NEW YEAR CHALLENGE
            </h1>
          </div>

          <div className="text-right">
            <p className="text-[10px] tracking-[0.2em] text-white/45">
              РАУНД
            </p>
            <p className="mt-1 text-xl text-amber-200">
              {session?.current_round ?? 1} / 5
            </p>
          </div>
        </header>

        {error && (
          <div className="mb-6 rounded-xl border border-red-400/20 bg-red-950/50 p-4 text-sm text-red-200 backdrop-blur-sm">
            {error}
          </div>
        )}

        {isPaused && session?.phase === "quiz" && (
          <div className="mb-8 rounded-2xl border border-amber-200/30 bg-amber-200/[0.08] px-6 py-6 text-center shadow-xl shadow-black/10 backdrop-blur-md">
            <p className="text-xs tracking-[0.35em] text-amber-200/70">
              NEW YEAR CHALLENGE
            </p>
            <h2 className="mt-3 font-serif text-2xl text-amber-100">
              Игра на паузе
            </h2>
            <p className="mt-3 text-sm text-white/55">
              Время остановлено. Ожидаем, когда организатор продолжит игру.
            </p>
            <p className="mt-4 text-xs tabular-nums text-amber-200/70">
              ОСТАЛОСЬ {Math.ceil(timeLeft)} СЕК.
            </p>
          </div>
        )}

        {isRoundResults ? (
          <section className="rounded-3xl border border-amber-200/20 bg-[#160d12]/75 p-10 text-center shadow-2xl shadow-black/20 backdrop-blur-md">
            <p className="text-xs tracking-[0.3em] text-amber-200/60">
              NEW YEAR CHALLENGE · РАУНД {session?.current_round}
            </p>

            <h2 className="mt-5 font-serif text-3xl text-amber-100">
              Раунд завершён
            </h2>

            <p className="mt-4 text-sm text-white/50">
              Все вопросы этого раунда пройдены.
            </p>

            <div className="mx-auto mt-8 max-w-md rounded-2xl border border-white/10 bg-black/35 p-5">
              <p className="text-xs tracking-[0.2em] text-amber-200/60">
                ТЕКУЩИЙ РЕЙТИНГ
              </p>

              <div className="mt-5 space-y-4">
                {rankedScores.length === 0 ? (
                  <p className="text-sm text-white/35">
                    Пока нет набранных баллов.
                  </p>
                ) : (
                  rankedScores.map((score, index) => (
                    <div
                      key={score.participant_id}
                      className="flex items-center justify-between gap-4 text-left"
                    >
                      <span className="text-xs text-white/40">
                        {index + 1}.
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm text-white/80">
                        {score.participant?.nickname ?? "Участник"}
                      </span>
                      <span className="text-sm tabular-nums text-amber-200">
                        {score.total_points}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {isHost ? (
              <div className="mt-9 flex flex-col items-center gap-4">
                <p className="text-xs tracking-[0.2em] text-white/45">
                  {session?.current_round === 5
                    ? "ОСНОВНАЯ ИГРА ЗАВЕРШЕНА"
                    : "ГОТОВЫ ПРОДОЛЖИТЬ?"}
                </p>

                <button
                  onClick={() => void startNextStage()}
                  disabled={startingNextRound || endingGame}
                  className="rounded-full border border-amber-200/50 bg-amber-200/10 px-10 py-4 text-xs tracking-[0.2em] text-amber-100 transition hover:bg-amber-200/20 disabled:cursor-wait disabled:opacity-50"
                >
                  {startingNextRound
                    ? "ЗАПУСК..."
                    : session?.current_round === 5
                      ? "ПЕРЕЙТИ К БОНУСНЫМ ЗАДАНИЯМ"
                      : "НАЧАТЬ СЛЕДУЮЩИЙ РАУНД"}
                </button>

                <button
                  onClick={() => void finishGame()}
                  disabled={endingGame || startingNextRound}
                  className="rounded-full border border-red-300/30 bg-red-950/20 px-8 py-3 text-[10px] tracking-[0.2em] text-red-200/75 transition hover:border-red-300/60 hover:bg-red-950/40 hover:text-red-100 disabled:cursor-wait disabled:opacity-50"
                >
                  {endingGame ? "ЗАВЕРШЕНИЕ ИГРЫ..." : "ЗАВЕРШИТЬ ИГРУ"}
                </button>
              </div>
            ) : (
              <p className="mt-9 text-xs tracking-[0.2em] text-white/30">
                ОЖИДАНИЕ ОРГАНИЗАТОРА
              </p>
            )}
          </section>
        ) : isBonusTasks ? (
          <section>
            <div className="mb-8 text-center">
              <p className="text-xs tracking-[0.3em] text-amber-200/60">
                NEW YEAR CHALLENGE · ФИНАЛЬНЫЙ ЭТАП
              </p>
              <h2 className="mt-5 font-serif text-3xl text-amber-100 md:text-4xl">
                Бонусные задания
              </h2>
              <p className="mt-4 text-sm text-white/60">
                Пять случайных испытаний. Отказаться можно без потери баллов.
              </p>
              <p className="mt-5 text-xs tracking-[0.15em] text-amber-200/70">
                ВЫПОЛНЕНО: {completedTasks} / 5
                {skippedTasks > 0 ? ` · ПРОПУЩЕНО: ${skippedTasks}` : ""}
              </p>
            </div>

            {bonusTasks.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-[#160d12]/75 p-8 text-center backdrop-blur-md">
                <p className="text-sm text-white/50">
                  Загружаем бонусные задания...
                </p>
              </div>
            ) : isHost ? (
              <div className="space-y-8">
                {myBonusTasks.length > 0 && (
                  <div>
                    <div className="mb-4 text-center">
                      <p className="text-xs tracking-[0.3em] text-amber-200/70">
                        ВАШИ БОНУСНЫЕ ЗАДАНИЯ
                      </p>
                      <p className="mt-2 text-sm text-white/45">
                        Здесь собраны все задания, назначенные лично вам.
                      </p>
                    </div>

                    <div className="grid gap-4">
                      {myBonusTasks.map((task) => {
                        const isBusy = taskActionId === task.id;

                        return (
                          <article
                            key={task.id}
                            className="rounded-3xl border border-amber-200/30 bg-[#24151a]/90 p-7 text-center shadow-xl shadow-black/20 backdrop-blur-md md:p-9"
                          >
                            <p className="text-xs tracking-[0.25em] text-amber-200/65">
                              ВАШЕ ЗАДАНИЕ · №
                              {String(task.task_number).padStart(2, "0")}
                            </p>

                            <h3 className="mt-6 font-serif text-2xl leading-relaxed text-amber-100 md:text-3xl">
                              {task.task_text}
                            </h3>

                            <p className="mt-5 text-sm text-amber-200">
                              НАГРАДА · {task.points}{" "}
                              {getPointsLabel(task.points).toUpperCase()}
                            </p>

                            <p className="mt-4 text-sm text-white/55">
                              Выполните задание перед всеми. После выполнения
                              Creator или Support подтвердит результат.
                            </p>

                            <button
                              onClick={() =>
                                void handleBonusTask(task, "refuse")
                              }
                              disabled={isBusy}
                              className="mt-7 rounded-full border border-white/15 px-8 py-3 text-xs tracking-[0.2em] text-white/55 transition hover:border-red-300/40 hover:text-red-200 disabled:opacity-50"
                            >
                              {isBusy
                                ? "ОБРАБОТКА..."
                                : "ОТКАЗАТЬСЯ ОТ ЭТОГО ЗАДАНИЯ"}
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-4 text-center">
                    <p className="text-xs tracking-[0.3em] text-amber-200/60">
                      ОБЩИЙ СПИСОК
                    </p>
                    <p className="mt-2 text-sm text-white/40">
                      Все пять заданий и их текущий статус.
                    </p>
                  </div>

                  <div className="grid gap-4">
                    {bonusTasks.map((task) => {
                      const isBusy = taskActionId === task.id;
                      const isAssignedToMe =
                        task.participant_id === participantId &&
                        task.status === "offered";

                      return (
                        <article
                          key={task.id}
                          className={`rounded-2xl border bg-[#160d12]/80 p-6 shadow-xl shadow-black/10 backdrop-blur-md ${
                            isAssignedToMe
                              ? "border-amber-200/35"
                              : "border-amber-200/15"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-xs tracking-[0.2em] text-amber-200/60">
                              ЗАДАНИЕ{" "}
                              {String(task.task_number).padStart(2, "0")}
                            </p>
                            <span className="text-sm text-amber-200">
                              +{task.points} {getPointsLabel(task.points)}
                            </span>
                          </div>

                          <h3 className="mt-4 font-serif text-xl text-white/90">
                            {task.task_text}
                          </h3>

                          <p className="mt-4 text-xs text-white/45">
                            {task.status === "completed"
                              ? "ВЫПОЛНЕНО"
                              : task.status === "skipped"
                                ? "НЕ ВЫПОЛНЕНО"
                                : task.status === "offered"
                                  ? isAssignedToMe
                                    ? "НАЗНАЧЕНО ВАМ · ОЖИДАЕТ ВЫПОЛНЕНИЯ"
                                    : "ОЖИДАЕТ ВЫПОЛНЕНИЯ"
                                  : "ОЖИДАНИЕ"}
                          </p>

                          {task.status === "offered" && (
                            <button
                              onClick={() =>
                                void handleBonusTask(task, "complete")
                              }
                              disabled={isBusy}
                              className="mt-5 rounded-full border border-amber-200/40 bg-amber-200/10 px-6 py-3 text-xs tracking-[0.15em] text-amber-100 transition hover:bg-amber-200/20 disabled:opacity-50"
                            >
                              {isBusy
                                ? "ОБРАБОТКА..."
                                : "ПОДТВЕРДИТЬ ВЫПОЛНЕНИЕ"}
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : myBonusTasks.length > 0 ? (
              <div className="mx-auto max-w-2xl space-y-5">
                <div className="text-center">
                  <p className="text-xs tracking-[0.3em] text-amber-200/60">
                    {myBonusTasks.length > 1
                      ? "ТВОИ БОНУСНЫЕ ЗАДАНИЯ"
                      : "ТВОЁ БОНУСНОЕ ЗАДАНИЕ"}
                  </p>
                  {myBonusTasks.length > 1 && (
                    <p className="mt-3 text-sm text-white/50">
                      У тебя несколько заданий. Каждое можно выполнить или
                      отклонить отдельно.
                    </p>
                  )}
                </div>

                {myBonusTasks.map((task) => {
                  const isBusy = taskActionId === task.id;

                  return (
                    <article
                      key={task.id}
                      className="rounded-3xl border border-amber-200/25 bg-[#24151a]/85 p-8 text-center shadow-2xl shadow-black/20 backdrop-blur-md md:p-12"
                    >
                      <p className="text-xs tracking-[0.25em] text-amber-200/60">
                        ЗАДАНИЕ{" "}
                        {String(task.task_number).padStart(2, "0")}
                      </p>

                      <h3 className="mt-7 font-serif text-2xl leading-relaxed text-amber-100 md:text-3xl">
                        {task.task_text}
                      </h3>

                      <p className="mt-6 text-sm text-amber-200">
                        НАГРАДА · {task.points}{" "}
                        {getPointsLabel(task.points).toUpperCase()}
                      </p>

                      <p className="mt-4 text-sm text-white/55">
                        Выполни задание перед всеми. Организатор или помощник
                        подтвердит результат.
                      </p>

                      <button
                        onClick={() => void handleBonusTask(task, "refuse")}
                        disabled={isBusy}
                        className="mt-8 rounded-full border border-white/15 px-8 py-3 text-xs tracking-[0.2em] text-white/55 transition hover:border-red-300/40 hover:text-red-200 disabled:opacity-50"
                      >
                        {isBusy
                          ? "ОБРАБОТКА..."
                          : "ОТКАЗАТЬСЯ ОТ ЗАДАНИЯ"}
                      </button>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-3xl border border-white/10 bg-[#160d12]/80 p-8 text-center backdrop-blur-md">
                <p className="font-serif text-2xl text-amber-100">
                  Пока нет задания
                </p>
                <p className="mt-4 text-sm text-white/55">
                  Возможно, задание уже выполняет другой участник. Следи за
                  обновлениями — если оно перейдёт к тебе, ты увидишь его здесь.
                </p>
              </div>
            )}
          </section>
        ) : isFinished ? (
          <section className="space-y-10">
            <div className="text-center">
              <p className="text-xs tracking-[0.35em] text-amber-200/60">
                NEW YEAR CHALLENGE
              </p>

              <h2 className="mt-5 font-serif text-4xl text-amber-100 md:text-5xl">
                Игра завершена
              </h2>

              <p className="mt-4 text-sm text-white/55">
                Игра завершена. Время узнать результаты.
              </p>
            </div>

            {winner ? (
              <>
                {/* Главная карточка чемпиона */}
                <div className="relative isolate overflow-hidden rounded-3xl border border-[#d8b66d]/50 bg-gradient-to-b from-[#3a2a19]/95 via-[#211711]/95 to-[#130d10]/95 px-6 py-12 text-center shadow-2xl shadow-black/40 backdrop-blur-md md:px-12 md:py-14">
                  {/* Мягкое золотое свечение */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 top-0 -z-10 h-64 w-64 -translate-x-1/2 rounded-full bg-[#d6ad5b]/15 blur-[85px]"
                  />

                  {/* Внутренняя рамка */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-3 rounded-[1.25rem] border border-[#d8b66d]/15"
                  />

                  {/* Декоративные угловые акценты */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-6 top-6 h-8 w-8 border-l border-t border-[#e6c77e]/50"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute right-6 top-6 h-8 w-8 border-r border-t border-[#e6c77e]/50"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-6 left-6 h-8 w-8 border-b border-l border-[#e6c77e]/50"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-6 right-6 h-8 w-8 border-b border-r border-[#e6c77e]/50"
                  />

                  <div className="relative">
                    <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border border-[#e6c77e]/40 bg-[#d6ad5b]/[0.08] shadow-[0_0_55px_rgba(214,173,91,0.16)]">
                      <span
                        className="text-5xl drop-shadow-[0_0_18px_rgba(230,199,126,0.45)]"
                        role="img"
                        aria-label="Кубок победителя"
                      >
                        🏆
                      </span>
                    </div>

                    <p className="mt-8 text-[10px] font-medium tracking-[0.45em] text-[#e6c77e]/80">
                      ЧЕМПИОН ВЕЧЕРА
                    </p>

                    <div className="mx-auto mt-5 flex max-w-xl items-center justify-center gap-4">
                      <span className="hidden h-px flex-1 bg-gradient-to-r from-transparent to-[#d8b66d]/50 sm:block" />

                      <h3 className="max-w-full break-words font-serif text-4xl leading-tight text-[#fff0c7] drop-shadow-[0_2px_18px_rgba(214,173,91,0.2)] md:text-5xl">
                        {winner.participant?.nickname ?? "Победитель"}
                      </h3>

                      <span className="hidden h-px flex-1 bg-gradient-to-l from-transparent to-[#d8b66d]/50 sm:block" />
                    </div>

                    <div className="mx-auto mt-7 flex max-w-xs flex-col items-center">
                      <div className="mt-5 flex items-baseline justify-center gap-2">
                        <span className="font-serif text-5xl tabular-nums text-[#f0cf83] drop-shadow-[0_0_20px_rgba(214,173,91,0.2)] md:text-6xl">
                          {winner.total_points}
                        </span>
                        <span className="text-xs font-medium tracking-[0.2em] text-[#e6c77e]/80">
                          {getPointsLabel(winner.total_points).toUpperCase()}
                        </span>
                      </div>

                      <div className="mt-5 h-px w-20 bg-gradient-to-r from-transparent via-[#d8b66d]/70 to-transparent" />
                    </div>

                    <p className="mt-7 text-[10px] font-medium tracking-[0.35em] text-white/40">
                      NEW YEAR CHALLENGE
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 items-end gap-3 md:gap-5">
                  {[
                    {
                      score: secondPlace,
                      place: "02",
                      height: "min-h-36",
                    },
                    {
                      score: winner,
                      place: "01",
                      height: "min-h-48",
                    },
                    {
                      score: thirdPlace,
                      place: "03",
                      height: "min-h-32",
                    },
                  ].map((item) => (
                    <div
                      key={item.place}
                      className={`${item.height} flex flex-col items-center justify-end rounded-t-2xl border border-amber-200/15 bg-[#160d12]/85 px-2 py-5 text-center backdrop-blur-md`}
                    >
                      <p className="text-2xl font-serif text-amber-200">
                        {item.place}
                      </p>

                      <p className="mt-3 w-full truncate text-sm text-white/80">
                        {item.score?.participant?.nickname ?? "—"}
                      </p>

                      <p className="mt-2 text-xs tabular-nums text-amber-200/70">
                        {item.score
                          ? `${item.score.total_points} ${getPointsLabel(item.score.total_points)}`
                          : "—"}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="rounded-3xl border border-white/10 bg-[#160d12]/80 p-8 text-center backdrop-blur-md">
                <p className="text-white/55">
                  Пока нет результатов для отображения.
                </p>
              </div>
            )}

            <div className="rounded-3xl border border-white/10 bg-[#160d12]/85 p-7 shadow-xl shadow-black/10 backdrop-blur-md md:p-9">
              <div className="text-center">
                <p className="text-xs tracking-[0.3em] text-amber-200/60">
                  ФИНАЛЬНЫЕ РЕЗУЛЬТАТЫ
                </p>
                <h3 className="mt-3 font-serif text-2xl text-amber-100">
                  Общий рейтинг
                </h3>
                <p className="mt-2 text-xs text-white/40">
                  Все баллы за викторину и бонусные задания
                </p>
              </div>

              <div className="mt-8 space-y-4">
                {rankedScores.map((score, index) => (
                  <div
                    key={score.participant_id}
                    className={`flex items-center gap-4 rounded-xl border p-4 ${
                      index === 0
                        ? "border-amber-200/25 bg-amber-200/[0.07]"
                        : "border-white/10 bg-black/20"
                    }`}
                  >
                    <span className="w-8 text-center font-serif text-xl text-amber-200/70">
                      {String(index + 1).padStart(2, "0")}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-white/85">
                        {score.participant?.nickname ?? "Участник"}
                      </p>
                    </div>

                    <span className="text-sm tabular-nums text-amber-200">
                      {score.total_points} {getPointsLabel(score.total_points)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="text-center">
              <button
                onClick={() => router.push("/room")}
                className="rounded-full border border-amber-200/40 bg-amber-200/10 px-10 py-4 text-xs tracking-[0.2em] text-amber-100 transition hover:bg-amber-200/20"
              >
                ВЕРНУТЬСЯ НА ВЕЧЕРИНКУ
              </button>
            </div>
          </section>
        ) : !currentQuestion ? (
          <section className="rounded-3xl border border-amber-200/15 bg-[#160d12]/85 p-10 text-center shadow-xl shadow-black/10 backdrop-blur-md">
            <p className="text-xs tracking-[0.3em] text-amber-200/60">
              ВОПРОСЫ ПОКА НЕ ДОБАВЛЕНЫ
            </p>
            <h2 className="mt-5 font-serif text-2xl">
              Скоро здесь начнётся битва
            </h2>
            <p className="mt-4 text-sm text-white/55">
              Банк вопросов ещё готовится. Вернитесь в игровую комнату.
            </p>
            <button
              onClick={() => router.push("/room/activities/challenge")}
              className="mt-8 rounded-full border border-amber-200/40 px-8 py-3 text-xs tracking-[0.2em] text-amber-200"
            >
              В КОМНАТУ
            </button>
          </section>
        ) : (
          <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
            <section>
              <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                <p className="text-xs tracking-[0.25em] text-white/50">
                  ВОПРОС{" "}
                  {(session?.current_question_index ?? 0) + 1}
                  {totalQuestions > 0 ? ` / ${totalQuestions}` : ""}
                </p>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-3">
                    <div className="h-1.5 w-28 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-amber-200"
                        style={{
                          width: `${Math.min(100, Math.max(0, (timeLeft / QUESTION_DURATION_SECONDS) * 100))}%`,
                          transition: "width 100ms linear",
                        }}
                      />
                    </div>
                    <span className="w-6 text-right text-sm tabular-nums text-amber-200">
                      {Math.ceil(timeLeft)}
                    </span>
                  </div>

                  {isHost && (
                    <button
                      onClick={() => void togglePause()}
                      disabled={pauseAction !== null}
                      className={`rounded-full border px-5 py-2.5 text-[10px] tracking-[0.18em] transition disabled:cursor-wait disabled:opacity-50 ${
                        isPaused
                          ? "border-emerald-200/40 bg-emerald-200/10 text-emerald-100 hover:bg-emerald-200/20"
                          : "border-amber-200/40 bg-amber-200/10 text-amber-100 hover:bg-amber-200/20"
                      }`}
                    >
                      {pauseAction
                        ? "ОБРАБОТКА..."
                        : isPaused
                          ? "▶ ПРОДОЛЖИТЬ"
                          : "Ⅱ ПАУЗА"}
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-3xl border border-amber-200/20 bg-[#160d12]/85 p-7 shadow-2xl shadow-black/20 backdrop-blur-md md:p-10">
                <p className="text-xs tracking-[0.3em] text-amber-200/70">
                  ЦЕНА ВОПРОСА · {currentQuestion.points}{" "}
                  {getPointsLabel(currentQuestion.points).toUpperCase()}
                </p>

                <h2 className="mt-8 font-serif text-2xl leading-relaxed md:text-3xl">
                  {currentQuestion.question}
                </h2>

                {currentQuestion.question_type === "free_response" ? (
                  <div className="mt-9">
                    <label className="mb-3 block text-xs tracking-[0.15em] text-white/50">
                      ТВОЙ ОТВЕТ
                    </label>

                    <textarea
                      value={answerDraft}
                      onChange={(event) => setAnswerDraft(event.target.value)}
                      disabled={
                        answered || sending || timeLeft === 0 || isPaused
                      }
                      rows={4}
                      maxLength={1000}
                      placeholder="Напиши свой ответ..."
                      className="w-full resize-y rounded-2xl border border-white/15 bg-black/35 px-5 py-4 text-base leading-relaxed text-white outline-none transition placeholder:text-white/30 focus:border-amber-200/50 disabled:opacity-50"
                    />

                    <button
                      onClick={() => void submitAnswer(answerDraft)}
                      disabled={
                        answered ||
                        sending ||
                        timeLeft === 0 ||
                        isPaused ||
                        !answerDraft.trim()
                      }
                      className="mt-4 rounded-full border border-amber-200/40 bg-amber-200/10 px-8 py-4 text-xs tracking-[0.2em] text-amber-100 transition hover:bg-amber-200/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {sending ? "ОТПРАВКА..." : "ОТПРАВИТЬ ОТВЕТ"}
                    </button>
                  </div>
                ) : (
                  <div className="mt-9 grid gap-3">
                    {(currentQuestion.options ?? []).map((option, index) => {
                      const isSelected = selectedAnswer === option;

                      return (
                        <button
                          key={`${currentQuestion.id}-${index}`}
                          onClick={() => void submitAnswer(option)}
                          disabled={
                            answered || sending || timeLeft === 0 || isPaused
                          }
                          className={`rounded-2xl border px-5 py-5 text-left text-sm transition ${
                            isSelected
                              ? "border-amber-200 bg-amber-200/10 text-amber-100"
                              : "border-white/15 bg-black/20 text-white/80 hover:border-amber-200/40 hover:bg-white/[0.04]"
                          } disabled:cursor-not-allowed disabled:opacity-60`}
                        >
                          <span className="mr-4 text-amber-200/60">
                            {String.fromCharCode(65 + index)}
                          </span>
                          {option}
                        </button>
                      );
                    })}
                  </div>
                )}

                {answered && answerResult && (
                  <div className="mt-8 rounded-2xl border border-amber-200/20 bg-amber-200/[0.07] p-6">
                    {answerResult.review_status === "pending" ? (
                      <>
                        <p className="text-lg font-serif text-amber-200">
                          Ответ отправлен!
                        </p>
                        <p className="mt-2 text-sm text-white/60">
                          Ожидаем проверки Creator или Support. Результат
                          появится здесь автоматически.
                        </p>
                        <p className="mt-3 text-xs tracking-[0.15em] text-amber-200/60">
                          ОЖИДАЕТ ПРОВЕРКИ
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-lg font-serif text-amber-200">
                          {answerResult.is_correct === true
                            ? "Верно! Отличная работа."
                            : currentQuestion.question_type === "free_response"
                              ? "Ответ не засчитан."
                              : "Неверно."}
                        </p>
                        <p className="mt-2 text-sm text-white/60">
                          Получено баллов: {answerResult.points_earned ?? 0}
                        </p>
                      </>
                    )}
                  </div>
                )}

                {timeLeft === 0 && !answered && !isPaused && (
                  <div className="mt-8 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/60">
                    Время вышло. Ответ на этот вопрос больше недоступен.
                    {!isHost && (
                      <p className="mt-2 text-white/45">
                        Ожидаем переключения вопроса.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {isHost && session && participantId && (
                <AnswerReviewPanel
                  sessionId={session.id}
                  reviewerId={participantId}
                />
              )}
            </section>

            <aside className="rounded-3xl border border-white/10 bg-[#160d12]/85 p-6 shadow-xl shadow-black/10 backdrop-blur-md">
              <p className="text-xs tracking-[0.25em] text-amber-200/70">
                ТЕКУЩИЙ РЕЙТИНГ
              </p>

              <div className="mt-6 space-y-5">
                {rankedScores.length === 0 ? (
                  <p className="text-sm text-white/45">
                    Пока нет набранных баллов.
                  </p>
                ) : (
                  rankedScores.map((score, index) => (
                    <div
                      key={score.participant_id}
                      className="flex items-center gap-3"
                    >
                      <span className="w-5 text-xs text-amber-200/60">
                        {index + 1}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-white/85">
                          {score.participant?.nickname ?? "Участник"}
                        </p>
                      </div>

                      <span className="text-sm tabular-nums text-amber-200">
                        {score.total_points}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </aside>
          </div>
        )}

        {isHost && isRoundResults && session && participantId && (
          <AnswerReviewPanel
            sessionId={session.id}
            reviewerId={participantId}
          />
        )}

        <footer className="mt-14 text-center">
          <p className="text-[10px] tracking-[0.35em] text-white/35">
            ONE NIGHT · ONE CHAMPION
          </p>
        </footer>
      </div>
    </main>
  );
}