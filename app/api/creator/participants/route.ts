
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

  const actualBuffer = Buffer.from(parts[2], "hex");
  const expectedBuffer = Buffer.from(expected, "hex");

  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

export async function GET(request: NextRequest) {
  if (!isCreator(request)) {
    return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin
    .from("participants")
    .select("id, nickname, avatar_url, role, status, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("PARTICIPANTS GET ERROR:", error.message);
    return NextResponse.json(
      { error: "Не удалось загрузить участников" },
      { status: 500 }
    );
  }

  return NextResponse.json({ participants: data });
}

export async function POST(request: NextRequest) {
  if (!isCreator(request)) {
    return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  }

  try {
    const body = await request.json();

    const nickname =
      typeof body.nickname === "string" ? body.nickname.trim() : "";

    const role = body.role;
    const avatar_url =
      typeof body.avatar_url === "string" && body.avatar_url.trim()
        ? body.avatar_url.trim()
        : null;

    if (!nickname || nickname.length > 30) {
      return NextResponse.json(
        { error: "Никнейм должен содержать от 1 до 30 символов" },
        { status: 400 }
      );
    }

    if (!["CREATOR", "SUPPORT", "GUEST"].includes(role)) {
      return NextResponse.json(
        { error: "Некорректная роль" },
        { status: 400 }
      );
    }

    if (avatar_url && !/^https?:\/\//i.test(avatar_url)) {
      return NextResponse.json(
        { error: "Некорректная ссылка на аватар" },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("participants")
      .insert({
        nickname,
        avatar_url,
        role,
        status: role === "CREATOR" ? "approved" : "invited",
      })
      .select("id, nickname, avatar_url, role, status, created_at")
      .single();

    if (error) {
      console.error("PARTICIPANTS POST ERROR:", error.message);

      if (error.code === "23505") {
        return NextResponse.json(
          { error: "Такой никнейм уже занят" },
          { status: 409 }
        );
      }

      return NextResponse.json(
        { error: "Не удалось добавить участника" },
        { status: 500 }
      );
    }

    return NextResponse.json({ participant: data }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Некорректный запрос" },
      { status: 400 }
    );
  }
}
