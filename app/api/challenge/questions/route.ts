import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get("sessionId");

    if (!sessionId) {
      const roundNumber = Number(searchParams.get("round") || 1);

      if (!Number.isInteger(roundNumber) || roundNumber < 1) {
        return NextResponse.json(
          { error: "Некорректный номер раунда" },
          { status: 400 }
        );
      }

      const { data: questions, error } = await supabaseAdmin
        .from("challenge_questions")
        .select(
          "id, question, options, points, round_number, question_type"
        )
        .eq("round_number", roundNumber)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });

      if (error) {
        console.error("CHALLENGE QUESTIONS LOAD ERROR:", error);
        return NextResponse.json(
          { error: "Не удалось загрузить вопросы" },
          { status: 500 }
        );
      }

      return NextResponse.json({ questions: questions || [] });
    }

    const { data: session, error: sessionError } = await supabaseAdmin
      .from("challenge_sessions")
      .select(
        "id, status, phase, current_round, current_question_index, question_started_at, question_ends_at, is_paused, paused_remaining_seconds"
      )
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError) {
      console.error("CHALLENGE SESSION QUESTION ERROR:", sessionError);
      return NextResponse.json(
        { error: "Не удалось загрузить игровую сессию" },
        { status: 500 }
      );
    }

    if (!session) {
      return NextResponse.json(
        { error: "Игровая сессия не найдена" },
        { status: 404 }
      );
    }

    const serverNow = Date.now();

    if (session.status !== "active" || session.phase !== "quiz") {
      return NextResponse.json({
        session,
        currentQuestion: null,
        totalQuestions: 0,
        remainingSeconds: 0,
        serverNow,
        hasAnswered: false,
        answer: null,
      });
    }

    const { data: questions, error: questionsError } = await supabaseAdmin
      .from("challenge_questions")
      .select(
        "id, question, options, points, round_number, question_type"
      )
      .eq("round_number", session.current_round)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });

    if (questionsError) {
      console.error("CHALLENGE QUESTIONS LOAD ERROR:", questionsError);
      return NextResponse.json(
        { error: "Не удалось загрузить вопросы раунда" },
        { status: 500 }
      );
    }

    const questionList = questions || [];
    const currentQuestion =
      questionList[session.current_question_index] ?? null;

    if (!currentQuestion) {
      return NextResponse.json({
        session,
        currentQuestion: null,
        totalQuestions: questionList.length,
        remainingSeconds: 0,
        serverNow,
        hasAnswered: false,
        answer: null,
      });
    }

    const { data: existingAnswer, error: answerError } = await supabaseAdmin
      .from("challenge_answers")
      .select(
        "id, answer, is_correct, points_earned, review_status"
      )
      .eq("session_id", sessionId)
      .eq("question_id", currentQuestion.id)
      .eq("participant_id", participant.id)
      .maybeSingle();

    if (answerError) {
      console.error("CHALLENGE ANSWER CHECK ERROR:", answerError);
      return NextResponse.json(
        { error: "Не удалось проверить ответ участника" },
        { status: 500 }
      );
    }

    let remainingSeconds = 0;

    if (session.is_paused) {
      remainingSeconds = Math.max(
        0,
        session.paused_remaining_seconds ?? 0
      );
    } else if (session.question_started_at && session.question_ends_at) {
      const startedAt = new Date(
        session.question_started_at
      ).getTime();

      const endsAt = new Date(
        session.question_ends_at
      ).getTime();

      const questionDuration = Math.max(
        0,
        (endsAt - startedAt) / 1000
      );

      const timeUntilDeadline = Math.max(
        0,
        (endsAt - serverNow) / 1000
      );

      remainingSeconds = Math.ceil(
        Math.min(questionDuration, timeUntilDeadline)
      );
    }

    return NextResponse.json({
      session,
      currentQuestion,
      totalQuestions: questionList.length,
      remainingSeconds,
      serverNow,
      hasAnswered: Boolean(existingAnswer),
      answer: existingAnswer
        ? {
            answer: existingAnswer.answer,
            is_correct: existingAnswer.is_correct,
            points_earned: existingAnswer.points_earned,
            review_status: existingAnswer.review_status,
          }
        : null,
    });
  } catch (error) {
    console.error("CHALLENGE QUESTIONS GET ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}