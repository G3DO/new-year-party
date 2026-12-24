import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Context = {
  params: Promise<{ id: string }>;
};

export async function POST(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    if (participant.role !== "CREATOR" && participant.role !== "SUPPORT") {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }

    const { id } = await context.params;

    const { data: idea, error: ideaError } = await supabaseAdmin
      .from("activity_ideas")
      .select("id, participant_id, title, description, status")
      .eq("id", id)
      .eq("status", "pending")
      .maybeSingle();

    if (ideaError) {
      console.error("IDEA APPROVAL LOAD ERROR:", ideaError);
      return NextResponse.json(
        { error: "Не удалось загрузить идею" },
        { status: 500 }
      );
    }

    if (!idea) {
      return NextResponse.json(
        { error: "Идея не найдена или уже одобрена" },
        { status: 404 }
      );
    }

    const { data: activity, error: createError } = await supabaseAdmin
      .from("ready_activities")
      .insert({
        idea_id: idea.id,
        participant_id: idea.participant_id,
        title: idea.title,
        description: idea.description,
        status: "planned",
      })
      .select()
      .single();

    if (createError || !activity) {
      console.error("READY ACTIVITY CREATE ERROR:", createError);
      return NextResponse.json(
        { error: "Не удалось перенести идею в готовые активности" },
        { status: 500 }
      );
    }

    const { error: updateError } = await supabaseAdmin
      .from("activity_ideas")
      .update({
        status: "approved",
        updated_at: new Date().toISOString(),
      })
      .eq("id", idea.id)
      .eq("status", "pending");

    if (updateError) {
      console.error("IDEA APPROVAL UPDATE ERROR:", updateError);

      await supabaseAdmin
        .from("ready_activities")
        .delete()
        .eq("id", activity.id);

      return NextResponse.json(
        { error: "Не удалось завершить одобрение идеи" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      activity,
    });
  } catch (error) {
    console.error("IDEA APPROVAL ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}