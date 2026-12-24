import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    if (!["CREATOR", "SUPPORT"].includes(participant.role)) {
      return NextResponse.json(
        {
          error: "Завершить игру может только организатор или помощник",
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const sessionId = body.sessionId;

    if (!sessionId) {
      return NextResponse.json(
        { error: "Не указана игровая сессия" },
        { status: 400 }
      );
    }

    const { data: session, error: sessionError } = await supabaseAdmin
      .from("challenge_sessions")
      .select("id, status, phase")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError || !session) {
      return NextResponse.json(
        { error: "Игровая сессия не найдена" },
        { status: 404 }
      );
    }

    if (session.status === "finished" || session.phase === "finished") {
      return NextResponse.json({
        success: true,
        message: "Игра уже завершена",
        session,
      });
    }

    if (session.status !== "active") {
      return NextResponse.json(
        { error: "Можно завершить только активную игру" },
        { status: 409 }
      );
    }

    const finishedAt = new Date().toISOString();

    const { data: updatedSession, error: updateError } =
      await supabaseAdmin
        .from("challenge_sessions")
        .update({
          status: "finished",
          phase: "finished",
          is_paused: false,
          paused_remaining_seconds: null,
          question_started_at: null,
          question_ends_at: null,
          updated_at: finishedAt,
        })
        .eq("id", sessionId)
        .eq("status", "active")
        .select()
        .maybeSingle();

    if (updateError) {
      console.error("CHALLENGE FINISH UPDATE ERROR:", updateError);

      return NextResponse.json(
        { error: "Не удалось завершить игру" },
        { status: 500 }
      );
    }

    if (!updatedSession) {
      return NextResponse.json(
        { error: "Состояние игры уже было изменено. Обновите страницу." },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "NEW YEAR CHALLENGE завершена",
      session: updatedSession,
    });
  } catch (error) {
    console.error("CHALLENGE FINISH ERROR:", error);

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