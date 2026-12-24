
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const body = await request.json();

    const sessionId =
      typeof body.sessionId === "string" ? body.sessionId : "";
    const questionId =
      typeof body.questionId === "string" ? body.questionId : "";
    const answer =
      typeof body.answer === "string" ? body.answer.trim() : "";

    if (!sessionId || !questionId || !answer) {
      return NextResponse.json(
        { error: "Необходимо указать сессию, вопрос и ответ" },
        { status: 400 }
      );
    }

    // Получаем актуальное состояние игры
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
        { error: "Игра сейчас не принимает ответы" },
        { status: 409 }
      );
    }

    if (session.is_paused) {
      return NextResponse.json(
        { error: "Игра на паузе. Ответы временно недоступны." },
        { status: 409 }
      );
    }

    // Проверяем срок ответа
    if (
      !session.question_ends_at ||
      Date.now() >= new Date(session.question_ends_at).getTime()
    ) {
      return NextResponse.json(
        { error: "Время на ответ закончилось" },
        { status: 409 }
      );
    }

    // Получаем вопросы текущего раунда
    const { data: questions, error: questionsError } = await supabaseAdmin
      .from("challenge_questions")
      .select("id")
      .eq("round_number", session.current_round)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });

    if (questionsError || !questions) {
      console.error("CHALLENGE QUESTIONS LOAD ERROR:", questionsError);

      return NextResponse.json(
        { error: "Не удалось проверить текущий вопрос" },
        { status: 500 }
      );
    }

    const currentQuestion = questions[session.current_question_index];

    if (!currentQuestion || currentQuestion.id !== questionId) {
      return NextResponse.json(
        { error: "Этот вопрос сейчас недоступен" },
        { status: 409 }
      );
    }

    // Загружаем тип вопроса и правильный ответ только на сервере
    const { data: question, error: questionError } = await supabaseAdmin
      .from("challenge_questions")
      .select("id, question_type, correct_answer, points, round_number")
      .eq("id", questionId)
      .single();

    if (questionError || !question) {
      return NextResponse.json(
        { error: "Вопрос не найден" },
        { status: 404 }
      );
    }

    const isFreeResponse = question.question_type === "free_response";

    const isCorrect = isFreeResponse
      ? null
      : answer.toLowerCase() === question.correct_answer.trim().toLowerCase();

    const pointsEarned = isFreeResponse
      ? null
      : isCorrect
        ? question.points
        : 0;

    const reviewStatus = isFreeResponse ? "pending" : "reviewed";

    // Сохраняем ответ
    const { error: answerError } = await supabaseAdmin
      .from("challenge_answers")
      .insert({
        session_id: sessionId,
        question_id: questionId,
        participant_id: participant.id,
        answer,
        is_correct: isCorrect,
        points_earned: pointsEarned,
        review_status: reviewStatus,
      });

    if (answerError) {
      if (answerError.code === "23505") {
        return NextResponse.json(
          { error: "Вы уже ответили на этот вопрос" },
          { status: 409 }
        );
      }

      console.error("CHALLENGE ANSWER SAVE ERROR:", answerError);

      return NextResponse.json(
        { error: "Не удалось сохранить ответ" },
        { status: 500 }
      );
    }

    // Начисляем баллы только за автоматически проверяемые ответы
    if (pointsEarned !== null && pointsEarned > 0) {
      const { data: existingScore, error: scoreLoadError } =
        await supabaseAdmin
          .from("challenge_scores")
          .select("id, total_points")
          .eq("session_id", sessionId)
          .eq("participant_id", participant.id)
          .maybeSingle();

      if (scoreLoadError) {
        console.error("CHALLENGE SCORE LOAD ERROR:", scoreLoadError);

        return NextResponse.json(
          { error: "Ответ сохранён, но не удалось обновить рейтинг" },
          { status: 500 }
        );
      }

      const newTotal = (existingScore?.total_points || 0) + pointsEarned;

      const { error: scoreError } = await supabaseAdmin
        .from("challenge_scores")
        .upsert(
          {
            session_id: sessionId,
            participant_id: participant.id,
            total_points: newTotal,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "session_id,participant_id" }
        );

      if (scoreError) {
        console.error("CHALLENGE SCORE UPDATE ERROR:", scoreError);

        return NextResponse.json(
          { error: "Ответ сохранён, но не удалось обновить рейтинг" },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      review_status: reviewStatus,
      is_correct: isCorrect,
      points_earned: pointsEarned,
      message: isFreeResponse
        ? "Ответ отправлен на проверку"
        : "Ответ проверен",
    });
  } catch (error) {
    console.error("CHALLENGE ANSWER API ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}
