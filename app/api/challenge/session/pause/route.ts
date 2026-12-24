import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const RESUME_DELAY_MS = 2000;
const MAX_QUESTION_SECONDS = 20;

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
        { error: "Управлять игрой может только организатор или помощник" },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));

    const sessionId =
      typeof body.sessionId === "string" ? body.sessionId : "";

    const action =
      typeof body.action === "string" ? body.action : "";

    if (!sessionId || !["pause", "resume"].includes(action)) {
      return NextResponse.json(
        { error: "Некорректные параметры запроса" },
        { status: 400 }
      );
    }

    const { data: session, error: sessionError } =
      await supabaseAdmin
        .from("challenge_sessions")
        .select(
          "id, status, phase, is_paused, paused_remaining_seconds, question_started_at, question_ends_at"
        )
        .eq("id", sessionId)
        .maybeSingle();

    if (sessionError) {
      console.error("CHALLENGE PAUSE LOAD ERROR:", sessionError);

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

    if (session.status !== "active" || session.phase !== "quiz") {
      return NextResponse.json(
        { error: "Сейчас нельзя изменить состояние игры" },
        { status: 409 }
      );
    }

    if (action === "pause") {
      if (session.is_paused) {
        return NextResponse.json(
          { error: "Игра уже на паузе" },
          { status: 409 }
        );
      }

      const now = Date.now();

      const startedAt = session.question_started_at
        ? new Date(session.question_started_at).getTime()
        : now;

      const endsAt = session.question_ends_at
        ? new Date(session.question_ends_at).getTime()
        : now;

      const questionDuration = Math.min(
        MAX_QUESTION_SECONDS,
        Math.max(0, (endsAt - startedAt) / 1000)
      );

      const remainingSeconds = Math.max(
        0,
        Math.min(
          questionDuration,
          (endsAt - now) / 1000
        )
      );

      const { data: updatedSession, error: updateError } =
        await supabaseAdmin
          .from("challenge_sessions")
          .update({
            is_paused: true,
            paused_remaining_seconds: Math.ceil(remainingSeconds),
            updated_at: new Date().toISOString(),
          })
          .eq("id", sessionId)
          .eq("status", "active")
          .eq("phase", "quiz")
          .eq("is_paused", false)
          .select(
            "id, status, phase, is_paused, paused_remaining_seconds, question_started_at, question_ends_at"
          )
          .maybeSingle();

      if (updateError) {
        console.error("CHALLENGE PAUSE UPDATE ERROR:", updateError);

        return NextResponse.json(
          { error: "Не удалось поставить игру на паузу" },
          { status: 500 }
        );
      }

      if (!updatedSession) {
        return NextResponse.json(
          { error: "Состояние игры уже изменилось. Обнови страницу." },
          { status: 409 }
        );
      }

      return NextResponse.json({
        success: true,
        session: updatedSession,
        serverNow: Date.now(),
      });
    }

    if (!session.is_paused) {
      return NextResponse.json(
        { error: "Игра не находится на паузе" },
        { status: 409 }
      );
    }

    const remainingSeconds = Math.max(
      0,
      Math.min(
        MAX_QUESTION_SECONDS,
        session.paused_remaining_seconds ?? 0
      )
    );

    const scheduledStart = new Date(
      Date.now() + RESUME_DELAY_MS
    );

    const newEndsAt = new Date(
      scheduledStart.getTime() + remainingSeconds * 1000
    );

    const { data: updatedSession, error: updateError } =
      await supabaseAdmin
        .from("challenge_sessions")
        .update({
          is_paused: false,
          paused_remaining_seconds: null,
          question_started_at: scheduledStart.toISOString(),
          question_ends_at: newEndsAt.toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", sessionId)
        .eq("status", "active")
        .eq("phase", "quiz")
        .eq("is_paused", true)
        .select(
          "id, status, phase, is_paused, paused_remaining_seconds, question_started_at, question_ends_at"
        )
        .maybeSingle();

    if (updateError) {
      console.error("CHALLENGE RESUME UPDATE ERROR:", updateError);

      return NextResponse.json(
        { error: "Не удалось продолжить игру" },
        { status: 500 }
      );
    }

    if (!updatedSession) {
      return NextResponse.json(
        { error: "Состояние игры уже изменилось. Обнови страницу." },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      session: updatedSession,
      serverNow: Date.now(),
    });
  } catch (error) {
    console.error("CHALLENGE PAUSE API ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}