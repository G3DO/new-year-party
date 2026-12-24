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
        { error: "Запускать игру может только организатор или помощник" },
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
      .select("id, status, current_round")
      .eq("id", sessionId)
      .single();

    if (sessionError || !session) {
      return NextResponse.json(
        { error: "Игровая сессия не найдена" },
        { status: 404 }
      );
    }

    if (session.status !== "waiting") {
      return NextResponse.json(
        { error: "Эту игру нельзя запустить" },
        { status: 409 }
      );
    }

    const { data: firstQuestion, error: questionError } =
      await supabaseAdmin
        .from("challenge_questions")
        .select("id")
        .eq("round_number", 1)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

    if (questionError) {
      console.error("CHALLENGE FIRST QUESTION ERROR:", questionError);

      return NextResponse.json(
        { error: "Не удалось проверить вопросы первого раунда" },
        { status: 500 }
      );
    }

    if (!firstQuestion) {
      return NextResponse.json(
        { error: "Вопросы первого раунда ещё не добавлены" },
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
          status: "active",
          current_round: 1,
          current_question_index: 0,
          question_started_at: startedAt.toISOString(),
          question_ends_at: endsAt.toISOString(),
          is_paused: false,
          paused_remaining_seconds: null,
          updated_at: new Date(serverNow).toISOString(),
        })
        .eq("id", sessionId)
        .eq("status", "waiting")
        .select(
          "id, status, current_round, current_question_index, question_started_at, question_ends_at, is_paused, paused_remaining_seconds"
        )
        .maybeSingle();

    if (updateError) {
      console.error("CHALLENGE START ERROR:", updateError);

      return NextResponse.json(
        { error: "Не удалось запустить игру" },
        { status: 500 }
      );
    }

    if (!updatedSession) {
      return NextResponse.json(
        { error: "Игра уже была запущена другим запросом" },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      session: updatedSession,
      serverNow,
    });
  } catch (error) {
    console.error("CHALLENGE START API ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}