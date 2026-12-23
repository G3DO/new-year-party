import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

function isCreator(request: NextRequest) {
  const secret = process.env.CREATOR_ACCESS_CODE;
  const session = request.cookies.get("creator_session")?.value;

  if (!secret || !session) return false;

  const parts = session.split(":");

  if (parts.length !== 3 || parts[0] !== "creator") {
    return false;
  }

  const expires = Number(parts[1]);

  if (
    !Number.isSafeInteger(expires) ||
    expires <= Math.floor(Date.now() / 1000)
  ) {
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

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const creator = isCreator(request);
    const participant = creator
      ? null
      : await getApprovedGuest(request);

    if (!creator && participant?.role !== "SUPPORT") {
      return NextResponse.json(
        { error: "Нет прав для модерации блюд" },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();

    if (!["approved", "rejected"].includes(body.status)) {
      return NextResponse.json(
        { error: "Некорректный статус блюда" },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("dishes")
      .update({
        status: body.status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select()
      .maybeSingle();

    if (error) {
      console.error("DISH MODERATION ERROR:", error.message);

      return NextResponse.json(
        { error: "Не удалось изменить статус блюда" },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Блюдо не найдено" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      dish: data,
    });
  } catch (error) {
    console.error("DISH MODERATION ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка модерации блюда" },
      { status: 500 }
    );
  }
}