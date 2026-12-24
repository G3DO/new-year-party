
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

    const { data: participants, error: participantsError } =
      await supabaseAdmin
        .from("participants")
        .select("id, nickname, avatar_url")
        .eq("status", "approved");

    if (participantsError) {
      console.error("CHALLENGE PARTICIPANTS LOAD ERROR:", participantsError);

      return NextResponse.json(
        { error: "Не удалось загрузить участников" },
        { status: 500 }
      );
    }

    const { data: scores, error: scoresError } = await supabaseAdmin
      .from("challenge_scores")
      .select("participant_id, total_points")
      .eq("session_id", sessionId);

    if (scoresError) {
      console.error("CHALLENGE SCORES LOAD ERROR:", scoresError);

      return NextResponse.json(
        { error: "Не удалось загрузить рейтинг" },
        { status: 500 }
      );
    }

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
