
import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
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
  if (!isCreator(request)) {
    return NextResponse.json(
      { error: "Нет доступа" },
      { status: 401 }
    );
  }

  try {
    const { id } = await context.params;
    const { decision } = await request.json();

    if (!["approved", "rejected"].includes(decision)) {
      return NextResponse.json(
        { error: "Некорректное решение" },
        { status: 400 }
      );
    }

    const { data: joinRequest, error: findError } =
      await supabaseAdmin
        .from("join_requests")
        .select("id, participant_id, status")
        .eq("id", id)
        .single();

    if (findError || !joinRequest) {
      return NextResponse.json(
        { error: "Заявка не найдена" },
        { status: 404 }
      );
    }

    if (joinRequest.status !== "pending") {
      return NextResponse.json(
        { error: "Эта заявка уже рассмотрена" },
        { status: 409 }
      );
    }

    const { error: requestError } = await supabaseAdmin
      .from("join_requests")
      .update({
        status: decision,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("status", "pending");

    if (requestError) {
      throw requestError;
    }

    const { error: participantError } = await supabaseAdmin
      .from("participants")
      .update({
        status: decision,
      })
      .eq("id", joinRequest.participant_id);

    if (participantError) {
      console.error("PARTICIPANT STATUS ERROR:", participantError.message);

      return NextResponse.json(
        { error: "Не удалось обновить статус участника" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message:
        decision === "approved"
          ? "Участник одобрен"
          : "Заявка отклонена",
    });
  } catch (error) {
    console.error("JOIN REQUEST REVIEW ERROR:", error);

    return NextResponse.json(
      { error: "Не удалось обработать заявку" },
      { status: 500 }
    );
  }
}
