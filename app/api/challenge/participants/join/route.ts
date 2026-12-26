
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const PRESENCE_TIMEOUT_MS = 90 * 1000;

export async function POST(request: NextRequest) {
  try {
    // 1. Проверяем авторизацию участника.
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    // 2. Получаем ID игровой сессии.
    const body = await request.json().catch(() => null);
    const sessionId = body?.sessionId;

    if (
      typeof sessionId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        sessionId
      )
    ) {
      return NextResponse.json(
        { error: "Некорректный ID игровой сессии" },
        { status: 400 }
      );
    }

    // 3. Проверяем игровую сессию.
    const { data: session, error: sessionError } = await supabaseAdmin
      .from("challenge_sessions")
      .select("id, status")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError) {
      console.error("CHALLENGE JOIN SESSION ERROR:", sessionError);

      return NextResponse.json(
        { error: "Не удалось проверить игровую сессию" },
        { status: 500 }
      );
    }

    if (!session) {
      return NextResponse.json(
        { error: "Игровая сессия не найдена" },
        { status: 404 }
      );
    }

    if (session.status !== "active") {
      return NextResponse.json(
        { error: "Игровая сессия ещё не активна" },
        { status: 409 }
      );
    }

    // 4. Проверяем, не зарегистрирован ли участник ранее.
    const { data: existing, error: existingError } = await supabaseAdmin
      .from("challenge_participants")
      .select(
        "id, participant_id, session_id, room_joined_at, challenge_joined_at"
      )
      .eq("session_id", sessionId)
      .eq("participant_id", participant.id)
      .maybeSingle();

    if (existingError) {
      console.error("CHALLENGE JOIN EXISTING ERROR:", existingError);

      return NextResponse.json(
        { error: "Не удалось проверить присутствие в игре" },
        { status: 500 }
      );
    }

    if (existing) {
      return NextResponse.json({
        success: true,
        alreadyRecorded: true,
        participantId: participant.id,
        sessionId,
        roomJoinedAt: existing.room_joined_at,
        challengeJoinedAt: existing.challenge_joined_at,
      });
    }

    // 5. Проверяем актуальное присутствие в основной комнате.
    const { data: roomPresence, error: roomError } = await supabaseAdmin
      .from("room_presence")
      .select("participant_id, room_joined_at, updated_at")
      .eq("participant_id", participant.id)
      .maybeSingle();

    if (roomError) {
      console.error("CHALLENGE JOIN ROOM PRESENCE ERROR:", roomError);

      return NextResponse.json(
        { error: "Не удалось проверить вход в основную комнату" },
        { status: 500 }
      );
    }

    if (!roomPresence) {
      return NextResponse.json(
        { error: "Сначала необходимо войти в основную комнату" },
        { status: 403 }
      );
    }

    const lastActivityTime = new Date(
      roomPresence.updated_at
    ).getTime();

    const nowTime = Date.now();

    if (!Number.isFinite(lastActivityTime)) {
      return NextResponse.json(
        { error: "Не удалось проверить время активности" },
        { status: 500 }
      );
    }

    const activityAge = nowTime - lastActivityTime;

    if (
      activityAge < 0 ||
      activityAge > PRESENCE_TIMEOUT_MS
    ) {
      return NextResponse.json(
        {
          error:
            "Необходимо вернуться в основную комнату и повторить подключение к Challenge",
        },
        { status: 403 }
      );
    }

    // 6. Фиксируем фактическое подключение к Challenge.
    const joinedAt = new Date().toISOString();

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("challenge_participants")
      .insert({
        session_id: sessionId,
        participant_id: participant.id,
        room_joined_at: roomPresence.room_joined_at,
        challenge_joined_at: joinedAt,
      })
      .select(
        "id, participant_id, session_id, room_joined_at, challenge_joined_at"
      )
      .single();

    // Обрабатываем одновременные запросы.
    if (insertError?.code === "23505") {
      const { data: concurrentRecord, error: concurrentError } =
        await supabaseAdmin
          .from("challenge_participants")
          .select(
            "id, participant_id, session_id, room_joined_at, challenge_joined_at"
          )
          .eq("session_id", sessionId)
          .eq("participant_id", participant.id)
          .maybeSingle();

      if (!concurrentError && concurrentRecord) {
        return NextResponse.json({
          success: true,
          alreadyRecorded: true,
          participantId: participant.id,
          sessionId,
          roomJoinedAt: concurrentRecord.room_joined_at,
          challengeJoinedAt: concurrentRecord.challenge_joined_at,
        });
      }
    }

    if (insertError) {
      console.error("CHALLENGE JOIN INSERT ERROR:", insertError);

      return NextResponse.json(
        { error: "Не удалось зарегистрировать подключение к игре" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      alreadyRecorded: false,
      participantId: participant.id,
      sessionId,
      roomJoinedAt: inserted.room_joined_at,
      challengeJoinedAt: inserted.challenge_joined_at,
    });
  } catch (error) {
    console.error("CHALLENGE PARTICIPANT JOIN ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}
