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

// Получение текущей игровой сессии
export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { data: session, error } = await supabaseAdmin
      .from("challenge_sessions")
      .select(SESSION_FIELDS)
      .in("status", ["waiting", "active", "finished"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("CHALLENGE SESSION LOAD ERROR:", error);

      return NextResponse.json(
        { error: "Не удалось загрузить игровую сессию" },
        { status: 500 }
      );
    }

    return NextResponse.json({ session: session || null });
  } catch (error) {
    console.error("CHALLENGE SESSION GET ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}

// Создание игровой сессии
export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    if (!["CREATOR", "SUPPORT"].includes(participant.role)) {
      return NextResponse.json(
        { error: "Создавать игру может только организатор или помощник" },
        { status: 403 }
      );
    }

    const { data: existingSession, error: existingError } =
      await supabaseAdmin
        .from("challenge_sessions")
        .select("id, status, phase")
        .in("status", ["waiting", "active"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (existingError) {
      console.error("CHALLENGE EXISTING SESSION ERROR:", existingError);

      return NextResponse.json(
        { error: "Не удалось проверить существующую игру" },
        { status: 500 }
      );
    }

    if (existingSession) {
      return NextResponse.json(
        {
          error: "Уже существует незавершённая игра",
          session: existingSession,
        },
        { status: 409 }
      );
    }

    const { data: session, error } = await supabaseAdmin
      .from("challenge_sessions")
      .insert({
        created_by: participant.id,
        status: "waiting",
        phase: "quiz",
        current_round: 0,
        current_question_index: 0,
        question_started_at: null,
        question_ends_at: null,
      })
      .select(SESSION_FIELDS)
      .single();

    if (error || !session) {
      console.error("CHALLENGE SESSION CREATE ERROR:", error);

      return NextResponse.json(
        { error: "Не удалось создать игровую сессию" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, session }, { status: 201 });
  } catch (error) {
    console.error("CHALLENGE SESSION POST ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}