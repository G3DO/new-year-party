
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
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

    // 1. Проверяем существование игровой сессии
    const { data: session, error: sessionError } = await supabaseAdmin
      .from("challenge_sessions")
      .select("id")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError) {
      console.error("CHALLENGE SESSION LOAD ERROR:", sessionError);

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

    // 2. Получаем только участников, реально подключившихся к Challenge
    const { data: challengeParticipants, error: participantsError } =
      await supabaseAdmin
        .from("challenge_participants")
        .select("participant_id")
        .eq("session_id", sessionId);

    if (participantsError) {
      console.error(
        "CHALLENGE ROSTER LOAD ERROR:",
        participantsError
      );

      return NextResponse.json(
        { error: "Не удалось загрузить состав игры" },
        { status: 500 }
      );
    }

    const participantIds = [
      ...new Set(
        (challengeParticipants || []).map((item) => item.participant_id)
      ),
    ];

    // Если никто ещё не подключился, возвращаем пустой рейтинг
    if (participantIds.length === 0) {
      return NextResponse.json({ scores: [] });
    }

    // 3. Загружаем профили только участников текущей игры
    const { data: participants, error: profilesError } =
      await supabaseAdmin
        .from("participants")
        .select("id, nickname, avatar_url")
        .in("id", participantIds)
        .eq("status", "approved");

    if (profilesError) {
      console.error(
        "CHALLENGE PARTICIPANT PROFILES ERROR:",
        profilesError
      );

      return NextResponse.json(
        { error: "Не удалось загрузить профили участников" },
        { status: 500 }
      );
    }

    // 4. Загружаем очки только для текущей игровой сессии
    const { data: scores, error: scoresError } = await supabaseAdmin
      .from("challenge_scores")
      .select("participant_id, total_points")
      .eq("session_id", sessionId)
      .in("participant_id", participantIds);

    if (scoresError) {
      console.error("CHALLENGE SCORES LOAD ERROR:", scoresError);

      return NextResponse.json(
        { error: "Не удалось загрузить рейтинг" },
        { status: 500 }
      );
    }

    // 5. Формируем рейтинг, включая участников с нулём очков
    const scoreMap = new Map(
      (scores || []).map((score) => [
        score.participant_id,
        score.total_points,
      ])
    );

    const result = (participants || [])
      .map((item) => ({
        participant_id: item.id,
        total_points: scoreMap.get(item.id) ?? 0,
        participant: {
          nickname: item.nickname,
          avatar_url: item.avatar_url,
        },
      }))
      .sort((a, b) => b.total_points - a.total_points);

    return NextResponse.json({ scores: result });
  } catch (error) {
    console.error("CHALLENGE SCORES API ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}
