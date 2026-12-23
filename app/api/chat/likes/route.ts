
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const reactions = ["❤️", "😁", "🔥", "👍", "🥂", "👀"];

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа к чату" },
        { status: 401 }
      );
    }

    const body = await request.json();

    const messageId =
      typeof body.message_id === "string" ? body.message_id : "";

    const reaction =
      typeof body.reaction === "string" ? body.reaction : "";

    const liked = body.liked;

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId) ||
      !reactions.includes(reaction) ||
      typeof liked !== "boolean"
    ) {
      return NextResponse.json(
        { error: "Некорректные данные" },
        { status: 400 }
      );
    }

    const { data: message, error: messageError } =
      await supabaseAdmin
        .from("chat_messages")
        .select("id")
        .eq("id", messageId)
        .is("deleted_at", null)
        .maybeSingle();

    if (messageError || !message) {
      return NextResponse.json(
        { error: "Сообщение не найдено" },
        { status: 404 }
      );
    }

    if (liked) {
      const { error } = await supabaseAdmin
        .from("chat_message_likes")
        .upsert(
          {
            message_id: messageId,
            participant_id: participant.id,
            reaction,
          },
          {
            onConflict: "message_id,participant_id,reaction",
            ignoreDuplicates: true,
          }
        );

      if (error) {
        console.error("CHAT REACTION ERROR:", error.message);

        return NextResponse.json(
          { error: "Не удалось поставить реакцию" },
          { status: 500 }
        );
      }
    } else {
      const { error } = await supabaseAdmin
        .from("chat_message_likes")
        .delete()
        .eq("message_id", messageId)
        .eq("participant_id", participant.id)
        .eq("reaction", reaction);

      if (error) {
        console.error("CHAT UNREACTION ERROR:", error.message);

        return NextResponse.json(
          { error: "Не удалось убрать реакцию" },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      liked,
    });
  } catch (error) {
    console.error("CHAT REACTION API ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка обработки реакции" },
      { status: 500 }
    );
  }
}
