
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const [{ data: tasks, error }, { data: participants, error: participantsError }] =
      await Promise.all([
        supabaseAdmin
          .from("tasks")
          .select(`
            *,
            creator:participants!tasks_created_by_fkey(nickname, avatar_url),
            task_assignees(
              id,
              participant_id,
              is_responsible,
              participants(nickname, avatar_url)
            )
          `)
          .order("created_at", { ascending: false }),
        supabaseAdmin
          .from("participants")
          .select("id, nickname, avatar_url, role, status")
          .eq("status", "approved")
          .order("nickname"),
      ]);

    if (error || participantsError) {
      console.error("TASKS LOAD ERROR:", error || participantsError);
      return NextResponse.json(
        { error: "Не удалось загрузить задачи" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      tasks: tasks || [],
      participants: participants || [],
    });
  } catch (error) {
    console.error("TASKS GET ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    const body = await request.json();

    const title =
      typeof body.title === "string" ? body.title.trim() : "";

    const description =
      typeof body.description === "string"
        ? body.description.trim()
        : "";

    const dueDate = body.due_date || null;

    const responsibleId =
      typeof body.responsible_id === "string"
        ? body.responsible_id
        : null;

    const assigneeIds: string[] = Array.isArray(body.assignee_ids)
      ? Array.from(
          new Set<string>(
            body.assignee_ids.filter(
              (id: unknown): id is string => typeof id === "string"
            )
          )
        )
      : [];

    if (!title || title.length > 150) {
      return NextResponse.json(
        { error: "Название должно содержать от 1 до 150 символов" },
        { status: 400 }
      );
    }

    if (description.length > 1000) {
      return NextResponse.json(
        { error: "Описание слишком длинное" },
        { status: 400 }
      );
    }

    if (responsibleId && !assigneeIds.includes(responsibleId)) {
      assigneeIds.push(responsibleId);
    }

    if (assigneeIds.length > 50) {
      return NextResponse.json(
        { error: "Слишком много исполнителей" },
        { status: 400 }
      );
    }

    if (
      dueDate &&
      (typeof dueDate !== "string" ||
        Number.isNaN(Date.parse(dueDate)))
    ) {
      return NextResponse.json(
        { error: "Некорректная дата" },
        { status: 400 }
      );
    }

    if (assigneeIds.length > 0) {
      const { data: validParticipants, error: validationError } =
        await supabaseAdmin
          .from("participants")
          .select("id")
          .in("id", assigneeIds)
          .eq("status", "approved");

      if (
        validationError ||
        validParticipants?.length !== assigneeIds.length
      ) {
        return NextResponse.json(
          { error: "Один или несколько участников недоступны" },
          { status: 400 }
        );
      }
    }

    const { data: task, error: taskError } = await supabaseAdmin
      .from("tasks")
      .insert({
        title,
        description,
        created_by: participant.id,
        due_date: dueDate,
      })
      .select()
      .single();

    if (taskError || !task) {
      console.error("TASK CREATE ERROR:", taskError);
      return NextResponse.json(
        { error: "Не удалось создать задачу" },
        { status: 500 }
      );
    }

    if (assigneeIds.length > 0) {
      const { error: assigneeError } = await supabaseAdmin
        .from("task_assignees")
        .insert(
          assigneeIds.map((id) => ({
            task_id: task.id,
            participant_id: id,
            is_responsible: id === responsibleId,
          }))
        );

      if (assigneeError) {
        await supabaseAdmin
          .from("tasks")
          .delete()
          .eq("id", task.id);

        console.error("TASK ASSIGNEE ERROR:", assigneeError);
        return NextResponse.json(
          { error: "Не удалось назначить исполнителей" },
          { status: 500 }
        );
      }
    }

    return NextResponse.json(
      { success: true, task },
      { status: 201 }
    );
  } catch (error) {
    console.error("TASKS POST ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}
