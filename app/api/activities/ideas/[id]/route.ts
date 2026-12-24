import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Context = {
  params: Promise<{ id: string }>;
};

// Редактирование собственной идеи
export async function PATCH(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await request.json();

    const title =
      typeof body.title === "string" ? body.title.trim() : "";

    const description =
      typeof body.description === "string"
        ? body.description.trim()
        : "";

    if (title.length < 1 || title.length > 150) {
      return NextResponse.json(
        { error: "Название должно содержать от 1 до 150 символов" },
        { status: 400 }
      );
    }

    if (description.length > 1000) {
      return NextResponse.json(
        { error: "Описание не должно превышать 1000 символов" },
        { status: 400 }
      );
    }

    const { data: idea, error } = await supabaseAdmin
      .from("activity_ideas")
      .update({
        title,
        description,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("participant_id", participant.id)
      .eq("status", "pending")
      .select("id, participant_id, title, description, status, created_at, updated_at")
      .maybeSingle();

    if (error) {
      console.error("IDEA UPDATE ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось изменить идею" },
        { status: 500 }
      );
    }

    if (!idea) {
      return NextResponse.json(
        { error: "Идея не найдена или вы не можете её изменить" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, idea });
  } catch (error) {
    console.error("IDEA PATCH ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}

// Удаление собственной идеи
export async function DELETE(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { id } = await context.params;

    const { data: idea, error } = await supabaseAdmin
      .from("activity_ideas")
      .delete()
      .eq("id", id)
      .eq("participant_id", participant.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("IDEA DELETE ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось удалить идею" },
        { status: 500 }
      );
    }

    if (!idea) {
      return NextResponse.json(
        { error: "Идея не найдена или вы не можете её удалить" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("IDEA DELETE ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}