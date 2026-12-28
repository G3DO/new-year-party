
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Необходима авторизация" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);

    if (
      !body ||
      typeof body.pollId !== "string" ||
      typeof body.optionId !== "string"
    ) {
      return NextResponse.json(
        { error: "Некорректные данные голосования" },
        { status: 400 }
      );
    }

    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (
      !uuidPattern.test(body.pollId) ||
      !uuidPattern.test(body.optionId)
    ) {
      return NextResponse.json(
        { error: "Некорректный идентификатор опроса или варианта" },
        { status: 400 }
      );
    }

    const { data: voteId, error } = await supabaseAdmin.rpc(
      "cast_chat_poll_vote",
      {
        p_poll_id: body.pollId,
        p_option_id: body.optionId,
        p_participant_id: participant.id,
      }
    );

    if (error || !voteId) {
      const message = error?.message ?? "";

      if (message.includes("POLL_CLOSED")) {
        return NextResponse.json(
          { error: "Этот опрос уже завершён" },
          { status: 409 }
        );
      }

      if (message.includes("POLL_NOT_FOUND")) {
        return NextResponse.json(
          { error: "Опрос не найден" },
          { status: 404 }
        );
      }

      if (
        message.includes("duplicate key") ||
        message.includes("chat_poll_votes_one_vote")
      ) {
        return NextResponse.json(
          { error: "Вы уже проголосовали в этом опросе" },
          { status: 409 }
        );
      }

      if (message.includes("INVALID_OPTION")) {
        return NextResponse.json(
          { error: "Выбранный вариант не принадлежит этому опросу" },
          { status: 400 }
        );
      }

      console.error("Chat poll vote error:", error);

      return NextResponse.json(
        { error: "Не удалось сохранить голос" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      voteId,
    });
  } catch (error) {
    console.error("Chat poll vote unexpected error:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}
