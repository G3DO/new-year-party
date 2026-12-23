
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
  const payload = `creator:${parts[1]}`;

  const expected = createHmac("sha256", secret)
    .update(payload)
    .digest("hex");

  const actualBuffer = Buffer.from(parts[2], "hex");
  const expectedBuffer = Buffer.from(expected, "hex");

  return (
    Number.isSafeInteger(expires) &&
    expires > Math.floor(Date.now() / 1000) &&
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  if (!isCreator(request)) {
    return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  }

  try {
    const { id } = await context.params;

    const { data, error } = await supabaseAdmin
      .from("invitations")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("INVITATION REVOKE ERROR:", error.message);
      return NextResponse.json(
        { error: "Не удалось отозвать приглашение" },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "Приглашение не найдено или уже отозвано" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("INVITATION REVOKE ERROR:", error);
    return NextResponse.json(
      { error: "Ошибка отзыва приглашения" },
      { status: 400 }
    );
  }
}
