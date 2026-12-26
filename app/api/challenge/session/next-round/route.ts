
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const QUESTION_DURATION_SECONDS = 20;
const QUESTION_START_DELAY_MS = 2000;

const TASK_BANK = [
  { text: "Произнеси оригинальный новогодний тост.", points: 5 },
  { text: "Изобрази бой курантов без слов.", points: 5 },
  { text: "Назови три своих достижения за этот год.", points: 5 },
  { text: "Придумай новогоднее предсказание для любого участника.", points: 5 },
  { text: "Назови пять новогодних фильмов за 15 секунд.", points: 5 },
  { text: "Спой припев любой новогодней песни.", points: 10 },
  { text: "Рассмеши всех участников за 30 секунд.", points: 10 },
  { text: "Изобрази известного персонажа, чтобы остальные угадали.", points: 10 },
  { text: "Придумай рекламный слоган для нашей вечеринки.", points: 10 },
  { text: "Расскажи самую смешную историю этого года.", points: 10 },
];

function shuffle<T>(items: T[]): T[] {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

async function ensureBonusTasks(sessionId: string) {
  const { data: existingTasks, error: existingError } = await supabaseAdmin
    .from("challenge_bonus_tasks")
    .select("id, participant_id")
    .eq("session_id", sessionId)
    .order("task_number", { ascending: true });

  if (existingError) {
    throw new Error("Не удалось проверить бонусные задания");
  }

  if (existingTasks && existingTasks.length > 0) {
    if (existingTasks.length !== 5) {
      throw new Error("Количество созданных бонусных заданий некорректно");
    }

    const { data: attempts, error: attemptsError } = await supabaseAdmin
      .from("challenge_bonus_task_attempts")
      .select("task_id")
      .in(
        "task_id",
        existingTasks.map((task) => task.id)
      );

    if (attemptsError) {
      throw new Error("Не удалось проверить попытки бонусных заданий");
    }

    const attemptedTaskIds = new Set(
      (attempts || []).map((attempt) => attempt.task_id)
    );

    const missingAttempts = existingTasks
      .filter((task) => task.participant_id && !attemptedTaskIds.has(task.id))
      .map((task) => ({
        task_id: task.id,
        participant_id: task.participant_id,
        status: "offered",
      }));

    if (missingAttempts.length > 0) {
      const { error: insertAttemptsError } = await supabaseAdmin
        .from("challenge_bonus_task_attempts")
        .insert(missingAttempts);

      if (insertAttemptsError && insertAttemptsError.code !== "23505") {
        throw new Error("Не удалось восстановить попытки бонусных заданий");
      }
    }

    return;
  }

  // Получаем только фактически подключившихся участников этой сессии
  const { data: challengeParticipants, error: participantsError } =
    await supabaseAdmin
      .from("challenge_participants")
      .select("participant_id")
      .eq("session_id", sessionId);

  if (participantsError) {
    console.error("CHALLENGE BONUS ROSTER ERROR:", participantsError);
    throw new Error("Не удалось получить состав участников игры");
  }

  const participantIds = [
    ...new Set(
      (challengeParticipants || []).map((item) => item.participant_id)
    ),
  ];

  if (participantIds.length === 0) {
    throw new Error(
      "Невозможно распределить бонусные задания: к игре не подключился ни один участник"
    );
  }

  const selectedTasks = shuffle(TASK_BANK).slice(0, 5);
  const shuffledParticipantIds = shuffle(participantIds);

  const taskRows = selectedTasks.map((task, index) => ({
    session_id: sessionId,
    task_number: index + 1,
    task_text: task.text,
    points: task.points,
    participant_id:
      shuffledParticipantIds[index % shuffledParticipantIds.length],
    status: "offered",
  }));

  const { data: createdTasks, error: createError } = await supabaseAdmin
    .from("challenge_bonus_tasks")
    .insert(taskRows)
    .select("id, participant_id");

  if (createError || !createdTasks || createdTasks.length !== 5) {
    console.error("BONUS TASKS CREATE ERROR:", createError);
    throw new Error("Не удалось создать бонусные задания");
  }

  const attemptRows = createdTasks
    .filter((task) => task.participant_id)
    .map((task) => ({
      task_id: task.id,
      participant_id: task.participant_id,
      status: "offered",
    }));

  const { error: attemptsError } = await supabaseAdmin
    .from("challenge_bonus_task_attempts")
    .insert(attemptRows);

  if (attemptsError) {
    console.error("BONUS TASK ATTEMPTS CREATE ERROR:", attemptsError);

    await supabaseAdmin
      .from("challenge_bonus_tasks")
      .delete()
      .eq("session_id", sessionId);

    throw new Error("Не удалось распределить бонусные задания");
  }
}

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    if (!["CREATOR", "SUPPORT"].includes(participant.role)) {
      return NextResponse.json(
        { error: "Управлять игрой может только организатор или помощник" },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const sessionId =
      typeof body.sessionId === "string" ? body.sessionId : "";

    if (!sessionId) {
      return NextResponse.json(
        { error: "Не указана игровая сессия" },
        { status: 400 }
      );
    }

    const { data: session, error: sessionError } = await supabaseAdmin
      .from("challenge_sessions")
      .select("id, status, phase, current_round")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError || !session) {
      return NextResponse.json(
        { error: "Игровая сессия не найдена" },
        { status: 404 }
      );
    }

    if (session.status !== "active" || session.phase !== "round_results") {
      return NextResponse.json(
        { error: "Сейчас нельзя перейти к следующему этапу" },
        { status: 409 }
      );
    }

    if (session.current_round >= 5) {
      await ensureBonusTasks(sessionId);

      const { data: updatedSession, error: updateError } =
        await supabaseAdmin
          .from("challenge_sessions")
          .update({
            phase: "bonus_tasks",
            question_started_at: null,
            question_ends_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", sessionId)
          .eq("status", "active")
          .eq("phase", "round_results")
          .eq("current_round", session.current_round)
          .select()
          .maybeSingle();

      if (updateError) {
        console.error("CHALLENGE BONUS PHASE ERROR:", updateError);

        return NextResponse.json(
          { error: "Не удалось перейти к бонусным заданиям" },
          { status: 500 }
        );
      }

      if (!updatedSession) {
        return NextResponse.json(
          { error: "Этап игры уже был изменён" },
          { status: 409 }
        );
      }

      return NextResponse.json({
        success: true,
        phase: "bonus_tasks",
        session: updatedSession,
      });
    }

    const nextRound = session.current_round + 1;

    const { count, error: questionsError } = await supabaseAdmin
      .from("challenge_questions")
      .select("id", { count: "exact", head: true })
      .eq("round_number", nextRound);

    if (questionsError) {
      console.error("CHALLENGE NEXT ROUND QUESTIONS ERROR:", questionsError);

      return NextResponse.json(
        { error: "Не удалось проверить вопросы следующего раунда" },
        { status: 500 }
      );
    }

    if (!count) {
      return NextResponse.json(
        { error: `Вопросы для раунда ${nextRound} ещё не подготовлены` },
        { status: 400 }
      );
    }

    const serverNow = Date.now();

    const startedAt = new Date(
      serverNow + QUESTION_START_DELAY_MS
    );

    const endsAt = new Date(
      startedAt.getTime() + QUESTION_DURATION_SECONDS * 1000
    );

    const { data: updatedSession, error: updateError } =
      await supabaseAdmin
        .from("challenge_sessions")
        .update({
          current_round: nextRound,
          current_question_index: 0,
          phase: "quiz",
          question_started_at: startedAt.toISOString(),
          question_ends_at: endsAt.toISOString(),
          is_paused: false,
          paused_remaining_seconds: null,
          updated_at: new Date(serverNow).toISOString(),
        })
        .eq("id", sessionId)
        .eq("status", "active")
        .eq("phase", "round_results")
        .eq("current_round", session.current_round)
        .select()
        .maybeSingle();

    if (updateError) {
      console.error("CHALLENGE NEXT ROUND UPDATE ERROR:", updateError);

      return NextResponse.json(
        { error: "Не удалось запустить следующий раунд" },
        { status: 500 }
      );
    }

    if (!updatedSession) {
      return NextResponse.json(
        { error: "Этап игры уже был изменён" },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      phase: "quiz",
      session: updatedSession,
      serverNow,
    });
  } catch (error) {
    console.error("CHALLENGE NEXT ROUND ERROR:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Внутренняя ошибка",
      },
      { status: 500 }
    );
  }
}
