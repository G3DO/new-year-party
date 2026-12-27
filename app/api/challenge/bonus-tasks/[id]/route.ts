
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Context = {
  params: Promise<{ id: string }>;
};

async function finishIfAllTasksClosed(sessionId: string) {
  const { data: tasks, error } = await supabaseAdmin
    .from("challenge_bonus_tasks")
    .select("status")
    .eq("session_id", sessionId);

  if (error || !tasks || tasks.length !== 5) {
    if (error) console.error("BONUS FINISH CHECK ERROR:", error);
    return;
  }

  const allClosed = tasks.every((task) =>
    ["completed", "skipped"].includes(task.status)
  );

  if (!allClosed) return;

  const { error: finishError } = await supabaseAdmin
    .from("challenge_sessions")
    .update({
      status: "finished",
      phase: "finished",
      question_started_at: null,
      question_ends_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId)
    .eq("status", "active")
    .eq("phase", "bonus_tasks");

  if (finishError) {
    console.error("BONUS SESSION FINISH ERROR:", finishError);
  }
}

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const action = body.action;

    const { data: task, error: taskError } = await supabaseAdmin
      .from("challenge_bonus_tasks")
      .select("*, session:challenge_sessions!challenge_bonus_tasks_session_id_fkey(id, status, phase)")
      .eq("id", id)
      .maybeSingle();

    if (taskError || !task) {
      return NextResponse.json(
        { error: "Задание не найдено" },
        { status: 404 }
      );
    }

    const session = Array.isArray(task.session)
      ? task.session[0]
      : task.session;

    if (
      !session ||
      session.status !== "active" ||
      session.phase !== "bonus_tasks"
    ) {
      return NextResponse.json(
        { error: "Сейчас бонусные задания не активны" },
        { status: 409 }
      );
    }

    // Получаем фактический состав именно этой игровой сессии
    const { data: roster, error: rosterError } = await supabaseAdmin
      .from("challenge_participants")
      .select("participant_id")
      .eq("session_id", task.session_id);

    if (rosterError) {
      console.error("BONUS TASK ROSTER ERROR:", rosterError);

      return NextResponse.json(
        { error: "Не удалось проверить состав участников игры" },
        { status: 500 }
      );
    }

    const rosterIds = [
      ...new Set((roster || []).map((item) => item.participant_id)),
    ];

    const rosterSet = new Set(rosterIds);

    // Проверяем, что назначенный получатель входит в состав игры
    if (task.participant_id && !rosterSet.has(task.participant_id)) {
      return NextResponse.json(
        { error: "Получатель задания не входит в состав этой игры" },
        { status: 409 }
      );
    }

    // Отказ участника
    if (action === "refuse") {
      if (task.status !== "offered") {
        return NextResponse.json(
          { error: "Это задание сейчас нельзя отклонить" },
          { status: 409 }
        );
      }

      if (task.participant_id !== participant.id) {
        return NextResponse.json(
          { error: "Это задание назначено другому участнику" },
          { status: 403 }
        );
      }

      if (!rosterSet.has(participant.id)) {
        return NextResponse.json(
          { error: "Вы не входите в состав этой игровой сессии" },
          { status: 403 }
        );
      }

      // Сохраняем отказ текущего получателя
      const { data: refusal, error: refusalError } = await supabaseAdmin
        .from("challenge_bonus_task_attempts")
        .update({
          status: "refused",
          updated_at: new Date().toISOString(),
        })
        .eq("task_id", id)
        .eq("participant_id", participant.id)
        .eq("status", "offered")
        .select("id")
        .maybeSingle();

      if (refusalError || !refusal) {
        console.error("BONUS REFUSAL ERROR:", refusalError);

        return NextResponse.json(
          {
            error:
              "Не удалось сохранить отказ. Возможно, задание уже изменилось.",
          },
          { status: 409 }
        );
      }

      // Получаем всех, кто уже пробовал выполнить это задание
      const { data: attempts, error: attemptsError } = await supabaseAdmin
        .from("challenge_bonus_task_attempts")
        .select("participant_id")
        .eq("task_id", id);

      if (attemptsError) {
        console.error("BONUS ATTEMPTS ERROR:", attemptsError);

        return NextResponse.json(
          { error: "Не удалось проверить историю отказов" },
          { status: 500 }
        );
      }

      const triedIds = new Set(
        (attempts || []).map((item) => item.participant_id)
      );

      // Исключаем всех, кто уже получал это задание
      // Кандидаты берутся только из фактического состава игры
      const remainingIds = rosterIds.filter(
        (participantId) => !triedIds.has(participantId)
      );

      let remaining: Array<{ id: string }> = [];

      if (remainingIds.length > 0) {
        const { data: remainingParticipants, error: remainingError } =
          await supabaseAdmin
            .from("participants")
            .select("id")
            .in("id", remainingIds)
            .eq("status", "approved");

        if (remainingError) {
          console.error(
            "BONUS REMAINING PARTICIPANTS ERROR:",
            remainingError
          );

          return NextResponse.json(
            { error: "Не удалось выбрать следующего участника" },
            { status: 500 }
          );
        }

        remaining = remainingParticipants || [];
      }

      // Если больше некому передать задание — закрываем его
      if (remaining.length === 0) {
        const { data: closedTask, error: closeError } = await supabaseAdmin
          .from("challenge_bonus_tasks")
          .update({
            status: "skipped",
            participant_id: null,
          })
          .eq("id", id)
          .eq("status", "offered")
          .select("id")
          .maybeSingle();

        if (closeError || !closedTask) {
          console.error("BONUS TASK CLOSE ERROR:", closeError);

          return NextResponse.json(
            { error: "Не удалось закрыть задание" },
            { status: 409 }
          );
        }

        await finishIfAllTasksClosed(task.session_id);

        return NextResponse.json({
          success: true,
          status: "skipped",
          message: "Все участники отказались. Задание закрыто без штрафов.",
        });
      }

      // Выбираем следующего участника только из оставшегося состава
      const nextParticipant =
        remaining[Math.floor(Math.random() * remaining.length)];

      // Сначала атомарно переназначаем задание
      const { data: updatedTask, error: taskUpdateError } =
        await supabaseAdmin
          .from("challenge_bonus_tasks")
          .update({
            participant_id: nextParticipant.id,
            status: "offered",
          })
          .eq("id", id)
          .eq("status", "offered")
          .eq("participant_id", participant.id)
          .select("id")
          .maybeSingle();

      if (taskUpdateError || !updatedTask) {
        console.error(
          "BONUS NEXT PARTICIPANT UPDATE ERROR:",
          taskUpdateError
        );

        return NextResponse.json(
          { error: "Задание уже изменилось или не удалось его переназначить" },
          { status: 409 }
        );
      }

      const { error: attemptCreateError } = await supabaseAdmin
        .from("challenge_bonus_task_attempts")
        .insert({
          task_id: id,
          participant_id: nextParticipant.id,
          status: "offered",
        });

      if (attemptCreateError) {
        console.error("BONUS NEXT ATTEMPT ERROR:", attemptCreateError);

        // Возвращаем задание прежнему получателю,
        // если историю новой попытки сохранить не удалось
        await supabaseAdmin
          .from("challenge_bonus_tasks")
          .update({
            participant_id: participant.id,
            status: "offered",
          })
          .eq("id", id)
          .eq("participant_id", nextParticipant.id)
          .eq("status", "offered");

        return NextResponse.json(
          { error: "Не удалось сохранить передачу задания" },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        status: "offered",
        nextParticipantId: nextParticipant.id,
        message: "Задание передано следующему участнику.",
      });
    }

    // Подтверждение выполнения организатором или помощником
    if (action === "complete") {
      if (!["CREATOR", "SUPPORT"].includes(participant.role)) {
        return NextResponse.json(
          {
            error:
              "Подтвердить выполнение может только организатор или помощник",
          },
          { status: 403 }
        );
      }

      if (task.status !== "offered" || !task.participant_id) {
        return NextResponse.json(
          { error: "Это задание нельзя подтвердить" },
          { status: 409 }
        );
      }

      if (!rosterSet.has(task.participant_id)) {
        return NextResponse.json(
          { error: "Получатель задания не входит в состав этой игры" },
          { status: 409 }
        );
      }

      // Сначала закрываем задание атомарным обновлением.
      // Это защищает от повторного начисления баллов.
      const { data: completedTask, error: taskUpdateError } =
        await supabaseAdmin
          .from("challenge_bonus_tasks")
          .update({ status: "completed" })
          .eq("id", id)
          .eq("status", "offered")
          .select("id")
          .maybeSingle();

      if (taskUpdateError || !completedTask) {
        console.error("BONUS COMPLETE TASK ERROR:", taskUpdateError);

        return NextResponse.json(
          {
            error:
              "Задание уже изменилось или не удалось его завершить",
          },
          { status: 409 }
        );
      }

      const { data: completedAttempt, error: attemptError } =
        await supabaseAdmin
          .from("challenge_bonus_task_attempts")
          .update({
            status: "completed",
            updated_at: new Date().toISOString(),
          })
          .eq("task_id", id)
          .eq("participant_id", task.participant_id)
          .eq("status", "offered")
          .select("id")
          .maybeSingle();

      if (attemptError || !completedAttempt) {
        console.error("BONUS COMPLETE ATTEMPT ERROR:", attemptError);

        await supabaseAdmin
          .from("challenge_bonus_tasks")
          .update({ status: "offered" })
          .eq("id", id)
          .eq("status", "completed");

        return NextResponse.json(
          { error: "Не удалось сохранить подтверждение выполнения" },
          { status: 500 }
        );
      }

      const { data: existingScore, error: scoreLoadError } =
        await supabaseAdmin
          .from("challenge_scores")
          .select("total_points")
          .eq("session_id", task.session_id)
          .eq("participant_id", task.participant_id)
          .maybeSingle();

      if (scoreLoadError) {
        console.error("BONUS SCORE LOAD ERROR:", scoreLoadError);

        return NextResponse.json(
          {
            error:
              "Задание подтверждено, но не удалось загрузить рейтинг",
          },
          { status: 500 }
        );
      }

      const { error: scoreError } = await supabaseAdmin
        .from("challenge_scores")
        .upsert(
          {
            session_id: task.session_id,
            participant_id: task.participant_id,
            total_points: (existingScore?.total_points || 0) + task.points,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "session_id,participant_id" }
        );

      if (scoreError) {
        console.error("BONUS SCORE UPDATE ERROR:", scoreError);

        return NextResponse.json(
          {
            error:
              "Не удалось начислить баллы. Обратись к организатору.",
          },
          { status: 500 }
        );
      }

      await finishIfAllTasksClosed(task.session_id);

      return NextResponse.json({
        success: true,
        status: "completed",
        points_earned: task.points,
        participant_id: task.participant_id,
      });
    }

    return NextResponse.json(
      { error: "Неизвестное действие" },
      { status: 400 }
    );
  } catch (error) {
    console.error("BONUS TASK PATCH ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}
