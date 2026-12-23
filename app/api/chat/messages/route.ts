
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const reactions = ["❤️", "😁", "🔥", "👍", "🥂", "👀"];

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа к чату" },
        { status: 401 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("chat_messages")
      .select(`
        id,
        content,
        created_at,
        deleted_at,
        participant_id,
        reply_to_id,
        participants (
          nickname,
          avatar_url
        ),
        chat_message_likes (
          reaction,
          participant_id,
          participants (
            nickname
          )
        )
      `)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      console.error("CHAT LOAD ERROR:", error.message);

      return NextResponse.json(
        { error: "Не удалось загрузить сообщения" },
        { status: 500 }
      );
    }

    const messages = (data || []).reverse().map((message: any) => {
      const likes = message.chat_message_likes || [];

      const groupedReactions = reactions.map((reaction) => {
        const matching = likes.filter(
          (like: any) => like.reaction === reaction
        );

        return {
          reaction,
          count: matching.length,
          liked_by_me: matching.some(
            (like: any) => like.participant_id === participant.id
          ),
          liked_by: matching.map((like: any) => {
            const author = Array.isArray(like.participants)
              ? like.participants[0]
              : like.participants;

            return author?.nickname || "Участник";
          }),
        };
      }).filter((item) => item.count > 0);

      return {
        ...message,
        reactions: groupedReactions,
        chat_message_likes: undefined,
      };
    });

    return NextResponse.json({ messages });
  } catch (error) {
    console.error("CHAT GET ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка загрузки чата" },
      { status: 500 }
    );
  }
}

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

    const content =
      typeof body.content === "string" ? body.content.trim() : "";

    const replyToId =
      typeof body.reply_to_id === "string" ? body.reply_to_id : null;

    if (!content || content.length > 2000) {
      return NextResponse.json(
        { error: "Сообщение должно содержать от 1 до 2000 символов" },
        { status: 400 }
      );
    }

    if (
      replyToId &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(replyToId)
    ) {
      return NextResponse.json(
        { error: "Некорректный ответ на сообщение" },
        { status: 400 }
      );
    }

    if (replyToId) {
      const { data: originalMessage, error: replyError } =
        await supabaseAdmin
          .from("chat_messages")
          .select("id")
          .eq("id", replyToId)
          .is("deleted_at", null)
          .maybeSingle();

      if (replyError || !originalMessage) {
        return NextResponse.json(
          { error: "Сообщение для ответа не найдено" },
          { status: 404 }
        );
      }
    }

    const { data, error } = await supabaseAdmin
      .from("chat_messages")
      .insert({
        participant_id: participant.id,
        content,
        reply_to_id: replyToId,
      })
      .select(`
        id,
        content,
        created_at,
        deleted_at,
        participant_id,
        reply_to_id,
        participants (
          nickname,
          avatar_url
        )
      `)
      .single();

    if (error) {
      console.error("CHAT SEND ERROR:", error.message);

      return NextResponse.json(
        { error: "Не удалось отправить сообщение" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      message: {
        ...data,
        reactions: [],
      },
    });
  } catch (error) {
    console.error("CHAT POST ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка отправки сообщения" },
      { status: 500 }
    );
  }
}
