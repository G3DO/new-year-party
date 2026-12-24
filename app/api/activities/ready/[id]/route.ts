import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Context = {
  params: Promise<{ id: string }>;
};

const allowedStatuses = ["planned", "in_progress", "completed"];

// Редактирование готовой активности
export async function PATCH(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    if (participant.role !== "CREATOR" && participant.role !== "SUPPORT") {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }

    const { id } = await context.params;
    const body = await request.json();

    const updates: {
      title?: string;
      description?: string;
      status?: string;
      updated_at: string;
    } = {
      updated_at: new Date().toISOString(),
    };

    if (body.title !== undefined) {
      if (typeof body.title !== "string") {
        return NextResponse.json(
          { error: "Некорректное название" },
          { status: 400 }
        );
      }

      const title = body.title.trim();

      if (title.length < 1 || title.length > 150) {
        return NextResponse.json(
          { error: "Название должно содержать от 1 до 150 символов" },
          { status: 400 }
        );
      }

      updates.title = title;
    }

    if (body.description !== undefined) {
      if (typeof body.description !== "string") {
        return NextResponse.json(
          { error: "Некорректное описание" },
          { status: 400 }
        );
      }

      const description = body.description.trim();

      if (description.length > 1000) {
        return NextResponse.json(
          { error: "Описание не должно превышать 1000 символов" },
          { status: 400 }
        );
      }

      updates.description = description;
    }

    if (body.status !== undefined) {
      if (!allowedStatuses.includes(body.status)) {
        return NextResponse.json(
          { error: "Некорректный статус активности" },
          { status: 400 }
        );
      }

      updates.status = body.status;
    }

    if (Object.keys(updates).length === 1) {
      return NextResponse.json(
        { error: "Нет данных для изменения" },
        { status: 400 }
      );
    }

    const { data: activity, error } = await supabaseAdmin
      .from("ready_activities")
      .update(updates)
      .eq("id", id)
      .select()
      .maybeSingle();

    if (error) {
      console.error("READY ACTIVITY UPDATE ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось изменить активность" },
        { status: 500 }
      );
    }

    if (!activity) {
      return NextResponse.json(
        { error: "Активность не найдена" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, activity });
  } catch (error) {
    console.error("READY ACTIVITY PATCH ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}

// Удаление готовой активности
export async function DELETE(request: NextRequest, context: Context) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    if (participant.role !== "CREATOR" && participant.role !== "SUPPORT") {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }

    const { id } = await context.params;

    const { data: activity, error } = await supabaseAdmin
      .from("ready_activities")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("READY ACTIVITY DELETE ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось удалить активность" },
        { status: 500 }
      );
    }

    if (!activity) {
      return NextResponse.json(
        { error: "Активность не найдена" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("READY ACTIVITY DELETE ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}