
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

    if (typeof body?.pollId !== "string") {
      return NextResponse.json(
        { error: "Не указан опрос" },
        { status: 400 }
      );
    }

    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(body.pollId)) {
      return NextResponse.json(
        { error: "Некорректный идентификатор опроса" },
        { status: 400 }
      );
    }

    const { data: poll, error: pollError } = await supabaseAdmin
      .from("chat_polls")
      .select("id, author_id, closed_at")
      .eq("id", body.pollId)
      .maybeSingle();

    if (pollError) {
      console.error("Chat poll lookup error:", pollError);

      return NextResponse.json(
        { error: "Не удалось проверить опрос" },
        { status: 500 }
      );
    }

    if (!poll) {
      return NextResponse.json(
        { error: "Опрос не найден" },
        { status: 404 }
      );
    }

    if (poll.author_id !== participant.id) {
      return NextResponse.json(
        { error: "Завершить опрос может только его автор" },
        { status: 403 }
      );
    }

    if (poll.closed_at) {
      return NextResponse.json(
        { error: "Опрос уже завершён" },
        { status: 409 }
      );
    }

    const { data: updatedPoll, error: updateError } =
      await supabaseAdmin
        .from("chat_polls")
        .update({ closed_at: new Date().toISOString() })
        .eq("id", body.pollId)
        .eq("author_id", participant.id)
        .is("closed_at", null)
        .select("id, closed_at")
        .maybeSingle();

    if (updateError) {
      console.error("Chat poll close error:", updateError);

      return NextResponse.json(
        { error: "Не удалось завершить опрос" },
        { status: 500 }
      );
    }

    if (!updatedPoll) {
      return NextResponse.json(
        { error: "Опрос уже завершён" },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      pollId: updatedPoll.id,
      closedAt: updatedPoll.closed_at,
    });
  } catch (error) {
    console.error("Chat poll close unexpected error:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}
