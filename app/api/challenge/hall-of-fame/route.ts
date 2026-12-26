
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    // Берём самую новую сессию, а не последнюю завершённую.
    // Это не позволяет старым тестовым результатам отображаться
    // во время ожидания или проведения новой игры.
    const { data: session, error: sessionError } = await supabaseAdmin
      .from("challenge_sessions")
      .select("id, phase, status, updated_at, created_at")
      .in("status", ["waiting", "active", "finished"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (sessionError) {
      console.error("HALL OF FAME SESSION ERROR:", sessionError);

      return NextResponse.json(
        { error: "Не удалось загрузить результаты" },
        { status: 500 }
      );
    }

    // Если сессий нет или последняя ещё не завершена,
    // Зал славы остаётся пустым.
    if (
      !session ||
      session.status !== "finished" ||
      session.phase !== "finished"
    ) {
      return NextResponse.json({
        finished: false,
        winners: [],
      });
    }

    const { data: roster, error: rosterError } = await supabaseAdmin
      .from("challenge_participants")
      .select("participant_id")
      .eq("session_id", session.id);

    if (rosterError) {
      console.error("HALL OF FAME ROSTER ERROR:", rosterError);

      return NextResponse.json(
        { error: "Не удалось загрузить состав участников" },
        { status: 500 }
      );
    }

    const participantIds = [
      ...new Set((roster || []).map((item) => item.participant_id)),
    ];

    if (participantIds.length === 0) {
      return NextResponse.json({
        finished: true,
        winners: [],
      });
    }

    const { data: participants, error: participantsError } =
      await supabaseAdmin
        .from("participants")
        .select("id, nickname, avatar_url")
        .in("id", participantIds)
        .eq("status", "approved");

    if (participantsError) {
      console.error("HALL OF FAME PARTICIPANTS ERROR:", participantsError);

      return NextResponse.json(
        { error: "Не удалось загрузить участников" },
        { status: 500 }
      );
    }

    const { data: scores, error: scoresError } = await supabaseAdmin
      .from("challenge_scores")
      .select("participant_id, total_points")
      .eq("session_id", session.id)
      .in("participant_id", participantIds);

    if (scoresError) {
      console.error("HALL OF FAME SCORES ERROR:", scoresError);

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

    const ranking = (participants || [])
      .map((item) => ({
        participant_id: item.id,
        nickname: item.nickname,
        avatar_url: item.avatar_url,
        total_points: scoreMap.get(item.id) ?? 0,
      }))
      .sort((a, b) => b.total_points - a.total_points);

    return NextResponse.json({
      finished: true,
      winners: ranking.slice(0, 3),
    });
  } catch (error) {
    console.error("HALL OF FAME API ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}
