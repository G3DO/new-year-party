
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const SESSION_FIELDS = `
  id,
  status,
  phase,
  current_round,
  current_question_index,
  question_started_at,
  question_ends_at,
  created_by,
  created_at,
  updated_at
`;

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
        { error: "Перезапускать игру может только организатор или помощник" },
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

    const { data: oldSession, error: loadError } = await supabaseAdmin
      .from("challenge_sessions")
      .select("id, status")
      .eq("id", sessionId)
      .maybeSingle();

    if (loadError || !oldSession) {
      return NextResponse.json(
        { error: "Игровая сессия не найдена" },
        { status: 404 }
      );
    }

    if (!["waiting", "active"].includes(oldSession.status)) {
      return NextResponse.json(
        { error: "Эта игра уже завершена" },
        { status: 409 }
      );
    }

    const finishedAt = new Date().toISOString();

    const { data: finishedSession, error: finishError } =
      await supabaseAdmin
        .from("challenge_sessions")
        .update({
          status: "finished",
          is_paused: false,
          paused_remaining_seconds: null,
          question_started_at: null,
          question_ends_at: null,
          updated_at: finishedAt,
        })
        .eq("id", sessionId)
        .eq("status", oldSession.status)
        .select("id")
        .maybeSingle();

    if (finishError) {
      console.error("CHALLENGE FINISH ERROR:", finishError);

      return NextResponse.json(
        { error: "Не удалось завершить предыдущую игру" },
        { status: 500 }
      );
    }

    if (!finishedSession) {
      return NextResponse.json(
        { error: "Состояние игры уже изменилось. Обнови страницу." },
        { status: 409 }
      );
    }

    const { data: newSession, error: createError } =
      await supabaseAdmin
        .from("challenge_sessions")
        .insert({
          created_by: participant.id,
          status: "waiting",
          phase: "quiz",
          current_round: 0,
          current_question_index: 0,
          question_started_at: null,
          question_ends_at: null,
          is_paused: false,
          paused_remaining_seconds: null,
        })
        .select(SESSION_FIELDS)
        .single();

    if (createError || !newSession) {
      console.error("CHALLENGE RESTART CREATE ERROR:", createError);

      // Если новая сессия не создалась, восстанавливаем старую.
      const { error: rollbackError } = await supabaseAdmin
        .from("challenge_sessions")
        .update({
          status: oldSession.status,
          updated_at: new Date().toISOString(),
        })
        .eq("id", sessionId)
        .eq("status", "finished");

      if (rollbackError) {
        console.error("CHALLENGE RESTART ROLLBACK ERROR:", rollbackError);
      }

      return NextResponse.json(
        { error: "Не удалось создать новую игру" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      session: newSession,
    });
  } catch (error) {
    console.error("CHALLENGE RESTART ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}
