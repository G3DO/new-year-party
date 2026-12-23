
import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

function isCreator(request: NextRequest) {
  const secret = process.env.CREATOR_ACCESS_CODE;
  const session = request.cookies.get("creator_session")?.value;

  if (!secret || !session) return false;

  const parts = session.split(":");
  if (parts.length !== 3 || parts[0] !== "creator") return false;

  const expires = Number(parts[1]);
  if (!Number.isSafeInteger(expires) || expires <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const expected = createHmac("sha256", secret)
    .update(`creator:${parts[1]}`)
    .digest("hex");

  const actual = Buffer.from(parts[2], "hex");
  const expectedBuffer = Buffer.from(expected, "hex");

  return (
    actual.length === expectedBuffer.length &&
    timingSafeEqual(actual, expectedBuffer)
  );
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  if (!isCreator(request)) {
    return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();

    const updates: Record<string, string | null> = {};

    if (typeof body.nickname === "string") {
      const nickname = body.nickname.trim();

      if (!nickname || nickname.length > 30) {
        return NextResponse.json(
          { error: "Никнейм должен содержать от 1 до 30 символов" },
          { status: 400 }
        );
      }

      updates.nickname = nickname;
    }

    if (typeof body.avatar_url === "string" || body.avatar_url === null) {
      const avatar = typeof body.avatar_url === "string"
        ? body.avatar_url.trim()
        : "";

      if (avatar && !/^https?:\/\//i.test(avatar)) {
        return NextResponse.json(
          { error: "Некорректная ссылка на аватар" },
          { status: 400 }
        );
      }

      updates.avatar_url = avatar || null;
    }

    if (body.role !== undefined) {
      if (!["CREATOR", "SUPPORT", "GUEST"].includes(body.role)) {
        return NextResponse.json(
          { error: "Некорректная роль" },
          { status: 400 }
        );
      }

      updates.role = body.role;
    }

    if (body.status !== undefined) {
      if (!["invited", "pending", "approved", "rejected", "removed"].includes(body.status)) {
        return NextResponse.json(
          { error: "Некорректный статус" },
          { status: 400 }
        );
      }

      updates.status = body.status;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "Нет данных для изменения" },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("participants")
      .update(updates)
      .eq("id", id)
      .neq("role", "CREATOR")
      .select("id, nickname, avatar_url, role, status, created_at")
      .maybeSingle();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: "Такой никнейм уже занят" },
          { status: 409 }
        );
      }

      console.error("PARTICIPANT UPDATE ERROR:", error.message);

      return NextResponse.json(
        { error: "Не удалось изменить участника" },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Участник не найден или защищён от изменений" },
        { status: 404 }
      );
    }

    return NextResponse.json({ participant: data });
  } catch {
    return NextResponse.json(
      { error: "Некорректный запрос" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  if (!isCreator(request)) {
    return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  }

  const { id } = await context.params;

  const { data, error } = await supabaseAdmin
    .from("participants")
    .delete()
    .eq("id", id)
    .neq("role", "CREATOR")
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("PARTICIPANT DELETE ERROR:", error.message);

    return NextResponse.json(
      { error: "Не удалось удалить участника" },
      { status: 500 }
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "Участник не найден или защищён от удаления" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true });
}
