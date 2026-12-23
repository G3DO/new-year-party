
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: NextRequest) {
  try {
    const token = request.nextUrl.searchParams.get("token");

    if (!token || token.length !== 64) {
      return NextResponse.json(
        { valid: false, error: "Некорректная ссылка" },
        { status: 400 }
      );
    }

    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const { data: invitation, error } = await supabaseAdmin
      .from("invitations")
      .select(`
        id,
        participant_id,
        expires_at,
        revoked_at,
        participants (
          id,
          nickname,
          avatar_url,
          status,
          role
        )
      `)
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (error || !invitation) {
      return NextResponse.json(
        { valid: false, error: "Приглашение не найдено" },
        { status: 404 }
      );
    }

    if (invitation.revoked_at) {
      return NextResponse.json(
        { valid: false, error: "Приглашение отозвано" },
        { status: 410 }
      );
    }

    if (new Date(invitation.expires_at).getTime() <= Date.now()) {
      return NextResponse.json(
        { valid: false, error: "Срок приглашения истёк" },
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
        { valid: false, error: "Участник больше не может вступить" },
        { status: 403 }
      );
    }

    return NextResponse.json({
      valid: true,
      participant: {
        id: participant.id,
        nickname: participant.nickname,
        avatar_url: participant.avatar_url,
        status: participant.status,
      },
    });
  } catch (error) {
    console.error("INVITATION VALIDATION ERROR:", error);

    return NextResponse.json(
      { valid: false, error: "Не удалось проверить приглашение" },
      { status: 500 }
    );
  }
}
