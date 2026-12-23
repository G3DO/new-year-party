import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Context = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await request.json();

    const { data: task, error: taskError } = await supabaseAdmin
      .from("tasks")
      .select("id, created_by")
      .eq("id", id)
      .maybeSingle();

    if (taskError || !task) {
      return NextResponse.json(
        { error: "Задача не найдена" },
        { status: 404 }
      );
    }

    const isOrganizer = participant.role === "CREATOR";
    const isSupport = participant.role === "SUPPORT";
    const isAuthor = task.created_by === participant.id;

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    // Редактирование названия, описания и срока
    const editingDetails =
      body.title !== undefined ||
      body.description !== undefined ||
      body.due_date !== undefined;

    if (editingDetails) {
      if (!isOrganizer && !isAuthor) {
        return NextResponse.json(
          { error: "Редактировать задачу может её автор или организатор" },
          { status: 403 }
        );
      }

      if (body.title !== undefined) {
        if (
          typeof body.title !== "string" ||
          body.title.trim().length < 1 ||
          body.title.trim().length > 150
        ) {
          return NextResponse.json(
            { error: "Название должно содержать от 1 до 150 символов" },
            { status: 400 }
          );
        }

        updates.title = body.title.trim();
      }

      if (body.description !== undefined) {
        if (
          typeof body.description !== "string" ||
          body.description.length > 1000
        ) {
          return NextResponse.json(
            { error: "Описание не должно превышать 1000 символов" },
            { status: 400 }
          );
        }

        updates.description = body.description.trim();
      }

      if (body.due_date !== undefined) {
        if (body.due_date === null || body.due_date === "") {
          updates.due_date = null;
        } else {
          const date = new Date(body.due_date);

          if (
            typeof body.due_date !== "string" ||
            Number.isNaN(date.getTime())
          ) {
            return NextResponse.json(
              { error: "Некорректная дата выполнения" },
              { status: 400 }
            );
          }

          updates.due_date = date.toISOString();
        }
      }
    }

    // Изменение статуса
    if (body.status !== undefined) {
      const allowedStatuses = ["open", "in_progress", "completed"];

      if (!allowedStatuses.includes(body.status)) {
        return NextResponse.json(
          { error: "Некорректный статус" },
          { status: 400 }
        );
      }

      const { data: assignment, error: assignmentError } =
        await supabaseAdmin
          .from("task_assignees")
          .select("id")
          .eq("task_id", id)
          .eq("participant_id", participant.id)
          .maybeSingle();

      if (assignmentError) {
        return NextResponse.json(
          { error: "Не удалось проверить исполнителя" },
          { status: 500 }
        );
      }

      if (!isOrganizer && !isSupport && !assignment) {
        return NextResponse.json(
          { error: "Изменять статус может только исполнитель или организатор" },
          { status: 403 }
        );
      }

      updates.status = body.status;
    }

    // Изменение исполнителей и ответственного
    const editingAssignments =
      body.responsible_id !== undefined ||
      body.assignee_ids !== undefined;

    let assigneeIds: string[] = [];
    let responsibleId: string | null = null;

    if (editingAssignments) {
      if (!isOrganizer) {
        return NextResponse.json(
          { error: "Назначать исполнителей может только организатор" },
          { status: 403 }
        );
      }

      if (!Array.isArray(body.assignee_ids)) {
        return NextResponse.json(
          { error: "Неверный список исполнителей" },
          { status: 400 }
        );
      }

      assigneeIds = Array.from(
        new Set<string>(
          body.assignee_ids.filter(
            (value: unknown): value is string => typeof value === "string"
          )
        )
      );

      responsibleId =
        typeof body.responsible_id === "string"
          ? body.responsible_id
          : null;

      if (assigneeIds.length > 50) {
        return NextResponse.json(
          { error: "Слишком много исполнителей" },
          { status: 400 }
        );
      }

      if (responsibleId && !assigneeIds.includes(responsibleId)) {
        return NextResponse.json(
          { error: "Ответственный должен входить в список исполнителей" },
          { status: 400 }
        );
      }

      if (assigneeIds.length > 0) {
        const { data: validParticipants, error } = await supabaseAdmin
          .from("participants")
          .select("id")
          .in("id", assigneeIds)
          .eq("status", "approved");

        if (
          error ||
          !validParticipants ||
          validParticipants.length !== assigneeIds.length
        ) {
          return NextResponse.json(
            { error: "Один или несколько участников недоступны" },
            { status: 400 }
          );
        }
      }
    }

    // Сохраняем изменения самой задачи
    if (Object.keys(updates).length > 1) {
      const { error } = await supabaseAdmin
        .from("tasks")
        .update(updates)
        .eq("id", id);

      if (error) {
        console.error("TASK UPDATE ERROR:", error);

        return NextResponse.json(
          { error: "Не удалось сохранить задачу" },
          { status: 500 }
        );
      }
    }

    // Сохраняем исполнителей
    if (editingAssignments) {
      const { error: deleteError } = await supabaseAdmin
        .from("task_assignees")
        .delete()
        .eq("task_id", id);

      if (deleteError) {
        console.error("TASK ASSIGNEES DELETE ERROR:", deleteError);

        return NextResponse.json(
          { error: "Не удалось обновить исполнителей" },
          { status: 500 }
        );
      }

      if (assigneeIds.length > 0) {
        const { error: insertError } = await supabaseAdmin
          .from("task_assignees")
          .insert(
            assigneeIds.map((participantId) => ({
              task_id: id,
              participant_id: participantId,
              is_responsible: participantId === responsibleId,
            }))
          );

        if (insertError) {
          console.error("TASK ASSIGNEES INSERT ERROR:", insertError);

          return NextResponse.json(
            { error: "Не удалось назначить исполнителей" },
            { status: 500 }
          );
        }
      }
    }

    const { data: updatedTask, error: reloadError } = await supabaseAdmin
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
      .eq("id", id)
      .single();

    if (reloadError) {
      console.error("TASK RELOAD ERROR:", reloadError);

      return NextResponse.json(
        { error: "Задача обновлена, но не удалось получить её данные" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      task: updatedTask,
    });
  } catch (error) {
    console.error("TASK PATCH ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant || participant.role !== "CREATOR") {
      return NextResponse.json(
        { error: "Удалять задачи может только организатор" },
        { status: 403 }
      );
    }

    const { id } = await context.params;

    const { error } = await supabaseAdmin
      .from("tasks")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("TASK DELETE ERROR:", error);

      return NextResponse.json(
        { error: "Не удалось удалить задачу" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("TASK DELETE ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}