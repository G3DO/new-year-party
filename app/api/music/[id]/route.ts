
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    if (
      participant.role !== "CREATOR" &&
      participant.role !== "SUPPORT"
    ) {
      return NextResponse.json(
        { error: "Недостаточно прав" },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();

    if (typeof body.is_played !== "boolean") {
      return NextResponse.json(
        { error: "Некорректный статус трека" },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("music_suggestions")
      .update({
        is_played: body.is_played,
      })
      .eq("id", id)
      .select()
      .maybeSingle();

    if (error) {
      console.error("MUSIC UPDATE ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось обновить трек" },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Трек не найден" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      suggestion: data,
    });
  } catch (error) {
    console.error("MUSIC UPDATE ERROR:", error);
    return NextResponse.json(
      { error: "Ошибка обновления трека" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    if (
      participant.role !== "CREATOR" &&
      participant.role !== "SUPPORT"
    ) {
      return NextResponse.json(
        { error: "Удалять предложения могут только организатор и помощник" },
        { status: 403 }
      );
    }

    const { id } = await context.params;

    const { data, error } = await supabaseAdmin
      .from("music_suggestions")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("MUSIC DELETE ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось удалить трек" },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Трек не найден" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
    });
  } catch (error) {
    console.error("MUSIC DELETE ERROR:", error);
    return NextResponse.json(
      { error: "Ошибка удаления трека" },
      { status: 500 }
    );
  }
}
