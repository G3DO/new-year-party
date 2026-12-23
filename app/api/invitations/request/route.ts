
import { NextRequest, NextResponse } from "next/server";
import { createHash, createHmac } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

function createGuestResponse(message: string, participantId: string) {
  const secret = process.env.CREATOR_ACCESS_CODE;

  if (!secret) {
    throw new Error("Session secret is not configured");
  }

  const expires = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30;
  const payload = `guest:${participantId}:${expires}`;

  const signature = createHmac("sha256", secret)
    .update(payload)
    .digest("hex");

  return NextResponse.json({
    success: true,
    message,
    sessionToken: `${payload}:${signature}`,
  });
}

export async function POST(request: NextRequest) {
  try {
    const { token } = await request.json();

    if (typeof token !== "string" || token.length !== 64) {
      return NextResponse.json(
        { error: "Некорректная ссылка" },
        { status: 400 }
      );
    }

    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const { data: invitation, error: invitationError } =
      await supabaseAdmin
        .from("invitations")
        .select(`
          id,
          participant_id,
          expires_at,
          revoked_at,
          participants (
            id,
            status,
            role
          )
        `)
        .eq("token_hash", tokenHash)
        .maybeSingle();

    if (invitationError || !invitation) {
      return NextResponse.json(
        { error: "Приглашение не найдено" },
        { status: 404 }
      );
    }

    if (invitation.revoked_at) {
      return NextResponse.json(
        { error: "Приглашение отозвано" },
        { status: 410 }
      );
    }

    if (new Date(invitation.expires_at).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: "Срок приглашения истёк" },
        { status: 410 }
      );
    }

    const participant = Array.isArray(invitation.participants)
      ? invitation.participants[0]
      : invitation.participants;

    if (
      !participant ||
      participant.role === "CREATOR" ||
      participant.status === "removed" ||
      participant.status === "rejected"
    ) {
      return NextResponse.json(
        { error: "Этот профиль больше недоступен" },
        { status: 403 }
      );
    }

    if (participant.status === "approved") {
      return createGuestResponse(
        "Доступ восстановлен",
        participant.id
      );
    }

    const { data: existingRequest, error: existingError } =
      await supabaseAdmin
        .from("join_requests")
        .select("id")
        .eq("participant_id", participant.id)
        .eq("status", "pending")
        .maybeSingle();

    if (existingError) {
      console.error("JOIN REQUEST CHECK ERROR:", existingError.message);

      return NextResponse.json(
        { error: "Не удалось проверить заявку" },
        { status: 500 }
      );
    }

    if (!existingRequest) {
      const { error: insertError } = await supabaseAdmin
        .from("join_requests")
        .insert({
          participant_id: participant.id,
          status: "pending",
        });

      if (insertError) {
        console.error("JOIN REQUEST CREATE ERROR:", insertError.message);

        return NextResponse.json(
          { error: "Не удалось отправить заявку" },
          { status: 500 }
        );
      }
    }

    const { error: updateError } = await supabaseAdmin
      .from("participants")
      .update({ status: "pending" })
      .eq("id", participant.id);

    if (updateError) {
      console.error("PARTICIPANT STATUS UPDATE ERROR:", updateError.message);

      return NextResponse.json(
        { error: "Не удалось обновить статус профиля" },
        { status: 500 }
      );
    }

    return createGuestResponse(
      existingRequest
        ? "Заявка уже отправлена и ожидает подтверждения"
        : "Заявка успешно отправлена",
      participant.id
    );
  } catch (error) {
    console.error("JOIN REQUEST ERROR:", error);

    return NextResponse.json(
      { error: "Не удалось отправить заявку" },
      { status: 400 }
    );
  }
}
