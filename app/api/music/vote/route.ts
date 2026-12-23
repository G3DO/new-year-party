
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа к голосованию" },
        { status: 401 }
      );
    }

    const body = await request.json();

    const suggestionId =
      typeof body.suggestion_id === "string"
        ? body.suggestion_id
        : "";

    const voted = body.voted;

    if (!suggestionId || typeof voted !== "boolean") {
      return NextResponse.json(
        { error: "Некорректные данные голосования" },
        { status: 400 }
      );
    }

    const { data: track, error: trackError } = await supabaseAdmin
      .from("music_suggestions")
      .select("id, status")
      .eq("id", suggestionId)
      .maybeSingle();

    if (trackError) {
      console.error("MUSIC VOTE TRACK ERROR:", trackError);
      return NextResponse.json(
        { error: "Не удалось проверить трек" },
        { status: 500 }
      );
    }

    if (!track || track.status !== "approved") {
      return NextResponse.json(
        { error: "Трек не найден" },
        { status: 404 }
      );
    }

    if (voted) {
      const { error } = await supabaseAdmin
        .from("music_votes")
        .upsert(
          {
            suggestion_id: suggestionId,
            participant_id: participant.id,
          },
          {
            onConflict: "suggestion_id,participant_id",
            ignoreDuplicates: true,
          }
        );

      if (error) {
        console.error("MUSIC VOTE INSERT ERROR:", error);
        return NextResponse.json(
          { error: "Не удалось сохранить голос" },
          { status: 500 }
        );
      }
    } else {
      const { error } = await supabaseAdmin
        .from("music_votes")
        .delete()
        .eq("suggestion_id", suggestionId)
        .eq("participant_id", participant.id);

      if (error) {
        console.error("MUSIC VOTE DELETE ERROR:", error);
        return NextResponse.json(
          { error: "Не удалось отменить голос" },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      voted,
    });
  } catch (error) {
    console.error("MUSIC VOTE ERROR:", error);
    return NextResponse.json(
      { error: "Ошибка голосования" },
      { status: 500 }
    );
  }
}
