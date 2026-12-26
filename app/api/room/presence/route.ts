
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

    const now = new Date().toISOString();

    // Проверяем, существует ли запись о присутствии.
    const { data: existing, error: existingError } = await supabaseAdmin
      .from("room_presence")
      .select("participant_id, room_joined_at")
      .eq("participant_id", participant.id)
      .maybeSingle();

    if (existingError) {
      console.error("ROOM PRESENCE LOAD ERROR:", existingError);

      return NextResponse.json(
        { error: "Не удалось проверить присутствие в комнате" },
        { status: 500 }
      );
    }

    // Первоначальное создание или повторный вход после отсутствия.
    const { data, error } = await supabaseAdmin
      .from("room_presence")
      .upsert(
        {
          participant_id: participant.id,
          room_joined_at: existing?.room_joined_at ?? now,
          updated_at: now,
        },
        {
          onConflict: "participant_id",
        }
      )
      .select("participant_id, room_joined_at, updated_at")
      .single();

    if (error) {
      console.error("ROOM PRESENCE UPSERT ERROR:", error);

      return NextResponse.json(
        { error: "Не удалось обновить присутствие в комнате" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      participantId: data.participant_id,
      roomJoinedAt: data.room_joined_at,
      updatedAt: data.updated_at,
    });
  } catch (error) {
    console.error("ROOM PRESENCE POST ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}
