
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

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

// Получение бонусных заданий и истории попыток
export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get("sessionId");

    if (!sessionId) {
      return NextResponse.json(
        { error: "Не указана игровая сессия" },
        { status: 400 }
      );
    }

    const { data: tasks, error: tasksError } = await supabaseAdmin
      .from("challenge_bonus_tasks")
      .select("*")
      .eq("session_id", sessionId)
      .order("task_number", { ascending: true });

    if (tasksError) {
      console.error("BONUS TASKS LOAD ERROR:", tasksError);
      return NextResponse.json(
        { error: "Не удалось загрузить задания" },
        { status: 500 }
      );
    }

    const taskIds = (tasks || []).map((task) => task.id);

    let attempts: Array<Record<string, unknown>> = [];

    if (taskIds.length > 0) {
      const { data, error } = await supabaseAdmin
        .from("challenge_bonus_task_attempts")
        .select("*")
        .in("task_id", taskIds)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("BONUS TASK ATTEMPTS LOAD ERROR:", error);
        return NextResponse.json(
          { error: "Не удалось загрузить историю заданий" },
          { status: 500 }
        );
      }

      attempts = data || [];
    }

    return NextResponse.json({ tasks: tasks || [], attempts });
  } catch (error) {
    console.error("BONUS TASKS GET ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}

// Создание пяти случайных бонусных заданий
export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    if (!["CREATOR", "SUPPORT"].includes(participant.role)) {
      return NextResponse.json(
        { error: "Создавать задания может только организатор или помощник" },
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
      .select("id, status")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError || !session) {
      return NextResponse.json(
        { error: "Игровая сессия не найдена" },
        { status: 404 }
      );
    }

    if (session.status !== "active") {
      return NextResponse.json(
        { error: "Бонусные задания можно создать только во время игры" },
        { status: 409 }
      );
    }

    const { data: existingTasks, error: existingError } =
      await supabaseAdmin
        .from("challenge_bonus_tasks")
        .select("id")
        .eq("session_id", sessionId);

    if (existingError) {
      console.error("BONUS TASKS CHECK ERROR:", existingError);
      return NextResponse.json(
        { error: "Не удалось проверить существующие задания" },
        { status: 500 }
      );
    }

    if (existingTasks && existingTasks.length > 0) {
      return NextResponse.json(
        { error: "Бонусные задания для этой игры уже созданы" },
        { status: 409 }
      );
    }

    // Получаем только участников, подключившихся к этой игровой сессии
    const { data: challengeParticipants, error: participantsError } =
      await supabaseAdmin
        .from("challenge_participants")
        .select("participant_id")
        .eq("session_id", sessionId);

    if (participantsError) {
      console.error("BONUS PARTICIPANTS LOAD ERROR:", participantsError);
      return NextResponse.json(
        { error: "Не удалось загрузить состав участников игры" },
        { status: 500 }
      );
    }

    const participantIds = [
      ...new Set(
        (challengeParticipants || []).map((item) => item.participant_id)
      ),
    ];

    if (participantIds.length === 0) {
      return NextResponse.json(
        { error: "Нет подключившихся участников для выдачи заданий" },
        { status: 409 }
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
      .select("*");

    if (createError || !createdTasks || createdTasks.length !== 5) {
      console.error("BONUS TASKS CREATE ERROR:", createError);

      return NextResponse.json(
        { error: "Не удалось создать бонусные задания" },
        { status: 500 }
      );
    }

    const attemptRows = createdTasks.map((task) => ({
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

      return NextResponse.json(
        { error: "Не удалось сохранить историю выдачи заданий" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { success: true, tasks: createdTasks },
      { status: 201 }
    );
  } catch (error) {
    console.error("BONUS TASKS POST ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}
