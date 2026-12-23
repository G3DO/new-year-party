
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Context = {
  params: Promise<{ id: string }>;
};

// Участник берёт задачу на себя
export async function POST(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { id } = await context.params;

    const { data: task, error: taskError } = await supabaseAdmin
      .from("tasks")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();

    if (taskError || !task) {
      return NextResponse.json({ error: "Задача не найдена" }, { status: 404 });
    }

    if (task.status === "completed") {
      return NextResponse.json(
        { error: "Нельзя взять завершённую задачу" },
        { status: 400 }
      );
    }

    const { data: existingAssignment, error: existingError } =
      await supabaseAdmin
        .from("task_assignees")
        .select("id")
        .eq("task_id", id)
        .eq("participant_id", participant.id)
        .maybeSingle();

    if (existingError) {
      return NextResponse.json(
        { error: "Не удалось проверить назначение" },
        { status: 500 }
      );
    }

    if (existingAssignment) {
      return NextResponse.json({
        success: true,
        message: "Вы уже участвуете в этой задаче",
      });
    }

    const { data: responsible, error: responsibleError } =
      await supabaseAdmin
        .from("task_assignees")
        .select("id")
        .eq("task_id", id)
        .eq("is_responsible", true)
        .maybeSingle();

    if (responsibleError) {
      return NextResponse.json(
        { error: "Не удалось проверить ответственного" },
        { status: 500 }
      );
    }

    const { error: insertError } = await supabaseAdmin
      .from("task_assignees")
      .insert({
        task_id: id,
        participant_id: participant.id,
        is_responsible: !responsible,
      });

    if (insertError) {
      console.error("TASK ASSIGN ERROR:", insertError);
      return NextResponse.json(
        { error: "Не удалось назначить вас на задачу" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      is_responsible: !responsible,
    });
  } catch (error) {
    console.error("TASK ASSIGN ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}

// Участник отказывается от участия в задаче
export async function DELETE(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { id } = await context.params;

    const { data: assignment, error: findError } = await supabaseAdmin
      .from("task_assignees")
      .select("id")
      .eq("task_id", id)
      .eq("participant_id", participant.id)
      .maybeSingle();

    if (findError) {
      return NextResponse.json(
        { error: "Не удалось проверить назначение" },
        { status: 500 }
      );
    }

    if (!assignment) {
      return NextResponse.json({ success: true });
    }

    const { error: deleteError } = await supabaseAdmin
      .from("task_assignees")
      .delete()
      .eq("id", assignment.id);

    if (deleteError) {
      console.error("TASK UNASSIGN ERROR:", deleteError);
      return NextResponse.json(
        { error: "Не удалось отказаться от задачи" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("TASK UNASSIGN ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}
