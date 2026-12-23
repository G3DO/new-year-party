
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const categories = [
  "Закуски",
  "Салаты",
  "Горячее",
  "Гарниры",
  "Десерты",
  "Напитки",
  "Другое",
];

function cleanStringList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 30) {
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
      .from("dishes")
      .select(`
        id,
        participant_id,
        title,
        description,
        category,
        photo_url,
        allergens,
        status,
        created_at,
        participants (
          nickname,
          avatar_url
        )
      `)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("DISHES LOAD ERROR:", error.message);

      return NextResponse.json(
        { error: "Не удалось загрузить блюда" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      dishes: data || [],
    });
  } catch (error) {
    console.error("DISHES GET ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка загрузки блюд" },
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

    const category =
      typeof body.category === "string" ? body.category : "";

    const allergens = cleanStringList(body.allergens);

    const photoUrl =
      typeof body.photo_url === "string" && body.photo_url.trim()
        ? body.photo_url.trim()
        : null;

    if (!title || title.length > 100) {
      return NextResponse.json(
        { error: "Название должно содержать от 1 до 100 символов" },
        { status: 400 }
      );
    }

    if (description.length > 1000) {
      return NextResponse.json(
        { error: "Описание не должно превышать 1000 символов" },
        { status: 400 }
      );
    }

    if (!categories.includes(category)) {
      return NextResponse.json(
        { error: "Выбери корректную категорию" },
        { status: 400 }
      );
    }

    if (allergens === null) {
      return NextResponse.json(
        { error: "Некорректный список аллергенов" },
        { status: 400 }
      );
    }

    if (photoUrl && !/^https?:\/\/.+/i.test(photoUrl)) {
      return NextResponse.json(
        { error: "Некорректная ссылка на фотографию" },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("dishes")
      .insert({
        participant_id: participant.id,
        title,
        description,
        category,
        allergens,
        photo_url: photoUrl,
        status: "pending",
      })
      .select(`
        id,
        participant_id,
        title,
        description,
        category,
        photo_url,
        allergens,
        status,
        created_at,
        participants (
          nickname,
          avatar_url
        )
      `)
      .single();

    if (error) {
      console.error("DISH CREATE ERROR:", error.message);

      return NextResponse.json(
        { error: "Не удалось добавить блюдо" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        dish: data,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("DISH POST ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка добавления блюда" },
      { status: 500 }
    );
  }
}
