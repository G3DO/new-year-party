
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа к чату" },
        { status: 401 }
      );
    }

    const { id } = await context.params;

    const { data, error } = await supabaseAdmin
      .from("chat_messages")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
      .eq("participant_id", participant.id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("CHAT DELETE ERROR:", error.message);

      return NextResponse.json(
        { error: "Не удалось удалить сообщение" },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Сообщение не найдено или принадлежит другому участнику" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("CHAT DELETE ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка удаления сообщения" },
      { status: 500 }
    );
  }
}
