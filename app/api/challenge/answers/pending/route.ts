
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: NextRequest) {
  try {
    const reviewer = await getApprovedGuest(request);

    if (!reviewer) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    if (!["CREATOR", "SUPPORT"].includes(reviewer.role)) {
      return NextResponse.json(
        { error: "Просматривать ответы могут только Creator и Support" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get("sessionId");

    if (!sessionId) {
      return NextResponse.json(
        { error: "Не указана игровая сессия" },
        { status: 400 }
      );
    }

    const { data: session, error: sessionError } = await supabaseAdmin
      .from("challenge_sessions")
      .select("id")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError || !session) {
      return NextResponse.json(
        { error: "Игровая сессия не найдена" },
        { status: 404 }
      );
    }

    const { data: answers, error: answersError } = await supabaseAdmin
      .from("challenge_answers")
      .select(`
        id,
        answer,
        created_at,
        participant_id,
        question:challenge_questions!challenge_answers_question_id_fkey (
          id,
          question,
          points,
          round_number
        ),
        participant:participants!challenge_answers_participant_id_fkey (
          id,
          nickname,
          avatar_url,
          role
        )
      `)
      .eq("session_id", sessionId)
      .eq("review_status", "pending")
      .order("created_at", { ascending: true });

    if (answersError) {
      console.error("CHALLENGE PENDING ANSWERS ERROR:", answersError);

      return NextResponse.json(
        { error: "Не удалось загрузить ответы" },
        { status: 500 }
      );
    }

    const allowedAuthorRoles =
      reviewer.role === "CREATOR"
        ? ["SUPPORT", "GUEST"]
        : ["CREATOR", "GUEST"];

    const visibleAnswers = (answers || []).filter((answer) => {
      if (answer.participant_id === reviewer.id) {
        return false;
      }

      const participant = Array.isArray(answer.participant)
        ? answer.participant[0]
        : answer.participant;

      return Boolean(
        participant &&
          allowedAuthorRoles.includes(participant.role)
      );
    });

    return NextResponse.json({
      success: true,
      answers: visibleAnswers,
    });
  } catch (error) {
    console.error("CHALLENGE PENDING API ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}
