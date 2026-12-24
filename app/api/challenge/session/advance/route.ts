import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const QUESTION_DURATION_SECONDS = 20;
const QUESTION_START_DELAY_MS = 2000;

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    if (!["CREATOR", "SUPPORT"].includes(participant.role)) {
      return NextResponse.json(
        { error: "Переключать вопросы может только организатор или помощник" },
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
      .select(
        "id, status, phase, current_round, current_question_index, question_ends_at, is_paused"
      )
      .eq("id", sessionId)
      .single();

    if (sessionError || !session) {
      return NextResponse.json(
        { error: "Игровая сессия не найдена" },
        { status: 404 }
      );
    }

    if (session.status !== "active" || session.phase !== "quiz") {
      return NextResponse.json(
        { error: "Сейчас нельзя переключить вопрос" },
        { status: 409 }
      );
    }

    if (session.is_paused) {
      return NextResponse.json(
        { error: "Игра на паузе. Продолжите игру перед переключением вопроса." },
        { status: 409 }
      );
    }

    if (!session.question_ends_at) {
      return NextResponse.json(
        { error: "У текущего вопроса отсутствует таймер" },
        { status: 409 }
      );
    }

    const serverNow = Date.now();
    const deadline = new Date(session.question_ends_at).getTime();

    if (serverNow < deadline) {
      return NextResponse.json(
        { error: "Время на ответ ещё не закончилось" },
        { status: 409 }
      );
    }

    const { data: questions, error: questionsError } = await supabaseAdmin
      .from("challenge_questions")
      .select("id")
      .eq("round_number", session.current_round)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });

    if (questionsError || !questions) {
      console.error("CHALLENGE ADVANCE QUESTIONS ERROR:", questionsError);

      return NextResponse.json(
        { error: "Не удалось загрузить вопросы раунда" },
        { status: 500 }
      );
    }

    const nextIndex = session.current_question_index + 1;
    const now = new Date(serverNow).toISOString();

    // Последний вопрос: завершаем раунд.
    if (nextIndex >= questions.length) {
      const { data: completedSession, error: completeError } =
        await supabaseAdmin
          .from("challenge_sessions")
          .update({
            phase: "round_results",
            question_started_at: null,
            question_ends_at: null,
            updated_at: now,
          })
          .eq("id", sessionId)
          .eq("status", "active")
          .eq("phase", "quiz")
          .eq("is_paused", false)
          .eq("current_round", session.current_round)
          .eq("current_question_index", session.current_question_index)
          .eq("question_ends_at", session.question_ends_at)
          .select(
            "id, status, phase, current_round, current_question_index"
          )
          .maybeSingle();

      if (completeError) {
        console.error("CHALLENGE ROUND COMPLETE ERROR:", completeError);

        return NextResponse.json(
          { error: "Не удалось завершить раунд" },
          { status: 500 }
        );
      }

      if (!completedSession) {
        return NextResponse.json({
          success: true,
          alreadyAdvanced: true,
        });
      }

      return NextResponse.json({
        success: true,
        roundCompleted: true,
        session: completedSession,
        serverNow,
      });
    }

    // Следующий вопрос начнётся через 2 секунды.
    const scheduledStart = new Date(
      serverNow + QUESTION_START_DELAY_MS
    );

    const nextDeadline = new Date(
      scheduledStart.getTime() + QUESTION_DURATION_SECONDS * 1000
    );

    const { data: updatedSession, error: updateError } =
      await supabaseAdmin
        .from("challenge_sessions")
        .update({
          current_question_index: nextIndex,
          question_started_at: scheduledStart.toISOString(),
          question_ends_at: nextDeadline.toISOString(),
          updated_at: now,
        })
        .eq("id", sessionId)
        .eq("status", "active")
        .eq("phase", "quiz")
        .eq("is_paused", false)
        .eq("current_round", session.current_round)
        .eq("current_question_index", session.current_question_index)
        .eq("question_ends_at", session.question_ends_at)
        .select(
          "id, status, phase, current_round, current_question_index, question_started_at, question_ends_at, is_paused, paused_remaining_seconds"
        )
        .maybeSingle();

    if (updateError) {
      console.error("CHALLENGE ADVANCE UPDATE ERROR:", updateError);

      return NextResponse.json(
        { error: "Не удалось переключить вопрос" },
        { status: 500 }
      );
    }

    if (!updatedSession) {
      return NextResponse.json({
        success: true,
        alreadyAdvanced: true,
      });
    }

    return NextResponse.json({
      success: true,
      roundCompleted: false,
      session: updatedSession,
      serverNow,
    });
  } catch (error) {
    console.error("CHALLENGE ADVANCE API ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}