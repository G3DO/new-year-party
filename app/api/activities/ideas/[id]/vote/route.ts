import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Context = {
  params: Promise<{ id: string }>;
};

// Добавить голос
export async function POST(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { id } = await context.params;

    const { data: idea, error: ideaError } = await supabaseAdmin
      .from("activity_ideas")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();

    if (ideaError || !idea) {
      return NextResponse.json(
        { error: "Идея не найдена" },
        { status: 404 }
      );
    }

    if (idea.status !== "pending") {
      return NextResponse.json(
        { error: "Голосование за эту идею закрыто" },
        { status: 400 }
      );
    }

    const { error } = await supabaseAdmin
      .from("activity_idea_votes")
      .upsert(
        {
          idea_id: id,
          participant_id: participant.id,
        },
        {
          onConflict: "idea_id,participant_id",
          ignoreDuplicates: true,
        }
      );

    if (error) {
      console.error("IDEA VOTE ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось проголосовать" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, voted: true });
  } catch (error) {
    console.error("IDEA VOTE POST ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}

// Отменить голос
export async function DELETE(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { id } = await context.params;

    const { data: idea, error: ideaError } = await supabaseAdmin
      .from("activity_ideas")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();

    if (ideaError || !idea) {
      return NextResponse.json(
        { error: "Идея не найдена" },
        { status: 404 }
      );
    }

    if (idea.status !== "pending") {
      return NextResponse.json(
        { error: "Голосование за эту идею закрыто" },
        { status: 400 }
      );
    }

    const { error } = await supabaseAdmin
      .from("activity_idea_votes")
      .delete()
      .eq("idea_id", id)
      .eq("participant_id", participant.id);

    if (error) {
      console.error("IDEA VOTE DELETE ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось отменить голос" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, voted: false });
  } catch (error) {
    console.error("IDEA VOTE DELETE ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}