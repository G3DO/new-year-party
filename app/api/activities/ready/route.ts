import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

// Получение готовых активностей
export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { data: activities, error } = await supabaseAdmin
      .from("ready_activities")
      .select(`
        id,
        idea_id,
        participant_id,
        title,
        description,
        status,
        created_at,
        updated_at,
        creator:participants!ready_activities_participant_id_fkey(
          nickname,
          avatar_url
        )
      `)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("READY ACTIVITIES LOAD ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось загрузить активности" },
        { status: 500 }
      );
    }

    return NextResponse.json({ activities: activities || [] });
  } catch (error) {
    console.error("READY ACTIVITIES GET ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}

// Создание активности вручную
export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    if (participant.role !== "CREATOR" && participant.role !== "SUPPORT") {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }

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

    const { data: activity, error } = await supabaseAdmin
      .from("ready_activities")
      .insert({
        participant_id: participant.id,
        title,
        description,
        status: "planned",
      })
      .select(`
        id,
        idea_id,
        participant_id,
        title,
        description,
        status,
        created_at,
        updated_at,
        creator:participants!ready_activities_participant_id_fkey(
          nickname,
          avatar_url
        )
      `)
      .single();

    if (error || !activity) {
      console.error("READY ACTIVITY CREATE ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось создать активность" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { success: true, activity },
      { status: 201 }
    );
  } catch (error) {
    console.error("READY ACTIVITY POST ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}