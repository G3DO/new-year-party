
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const fields = [
  "allergies",
  "intolerances",
  "dietary_choices",
  "avoided_foods",
] as const;

type PreferenceField = (typeof fields)[number];

function cleanList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 50) {
    return null;
  }

  const result: string[] = [];

  for (const item of value) {
    if (typeof item !== "string" || item.length > 100) {
      return null;
    }

    const cleaned = item.trim();

    if (cleaned && !result.includes(cleaned)) {
      result.push(cleaned);
    }
  }

  return result;
}

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("dietary_preferences")
      .select(`
        id,
        participant_id,
        allergies,
        intolerances,
        dietary_choices,
        avoided_foods,
        notes,
        updated_at,
        participants (
          nickname,
          avatar_url
        )
      `)
      .order("updated_at", { ascending: false });

    if (error) {
      console.error("DIETARY LOAD ERROR:", error.message);

      return NextResponse.json(
        { error: "Не удалось загрузить предпочтения" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      preferences: data || [],
    });
  } catch (error) {
    console.error("DIETARY GET ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка загрузки предпочтений" },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    const body = await request.json();

    const values: Record<PreferenceField, string[]> = {
      allergies: [],
      intolerances: [],
      dietary_choices: [],
      avoided_foods: [],
    };

    for (const field of fields) {
      const cleaned = cleanList(body[field]);

      if (cleaned === null) {
        return NextResponse.json(
          { error: "Проверьте заполнение списков предпочтений" },
          { status: 400 }
        );
      }

      values[field] = cleaned;
    }

    const notes =
      typeof body.notes === "string" ? body.notes.trim() : "";

    if (notes.length > 500) {
      return NextResponse.json(
        { error: "Примечание не должно превышать 500 символов" },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("dietary_preferences")
      .upsert(
        {
          participant_id: participant.id,
          ...values,
          notes,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "participant_id" }
      )
      .select()
      .single();

    if (error) {
      console.error("DIETARY SAVE ERROR:", error.message);

      return NextResponse.json(
        { error: "Не удалось сохранить предпочтения" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      preference: data,
    });
  } catch (error) {
    console.error("DIETARY PUT ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка сохранения предпочтений" },
      { status: 500 }
    );
  }
}
