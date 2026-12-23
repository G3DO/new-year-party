
import { NextRequest, NextResponse } from "next/server";
import {
  createHash,
  createHmac,
  timingSafeEqual,
  randomBytes,
} from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  "https://special-broccoli-6vx9w5pg76qpcrrww-3000.app.github.dev";

function isCreator(request: NextRequest) {
  const secret = process.env.CREATOR_ACCESS_CODE;
  const session = request.cookies.get("creator_session")?.value;

  if (!secret || !session) return false;

  const parts = session.split(":");
  if (parts.length !== 3 || parts[0] !== "creator") return false;

  const expires = Number(parts[1]);
  const expected = createHmac("sha256", secret)
    .update(`creator:${parts[1]}`)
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

export async function GET(request: NextRequest) {
  if (!isCreator(request)) {
    return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin
    .from("invitations")
    .select(`
      id,
      participant_id,
      expires_at,
      revoked_at,
      created_at,
      participants (
        nickname
      )
    `)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("INVITATIONS LIST ERROR:", error.message);
    return NextResponse.json(
      { error: "Не удалось загрузить приглашения" },
      { status: 500 }
    );
  }

  return NextResponse.json({ invitations: data });
}

export async function POST(request: NextRequest) {
  if (!isCreator(request)) {
    return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  }

  try {
    const { participantId } = await request.json();

    if (typeof participantId !== "string") {
      return NextResponse.json(
        { error: "Не выбран участник" },
        { status: 400 }
      );
    }

    const { data: participant, error: participantError } =
      await supabaseAdmin
        .from("participants")
        .select("id, role, status")
        .eq("id", participantId)
        .maybeSingle();

    if (participantError || !participant || participant.role === "CREATOR") {
      return NextResponse.json(
        { error: "Участник не найден" },
        { status: 404 }
      );
    }

    if (
      participant.status === "removed" ||
      participant.status === "rejected"
    ) {
      return NextResponse.json(
        { error: "Нельзя пригласить этого участника" },
        { status: 400 }
      );
    }

    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");

    const expiresAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000
    ).toISOString();

    const { error: insertError } = await supabaseAdmin
      .from("invitations")
      .insert({
        participant_id: participantId,
        token_hash: tokenHash,
        expires_at: expiresAt,
      });

    if (insertError) {
      console.error("INVITATION CREATE ERROR:", insertError.message);
      return NextResponse.json(
        { error: "Не удалось создать приглашение" },
        { status: 500 }
      );
    }

    const invitationUrl = new URL("/invite", SITE_URL);
    invitationUrl.searchParams.set("token", token);

    return NextResponse.json({
      success: true,
      url: invitationUrl.toString(),
      expiresAt,
    });
  } catch (error) {
    console.error("INVITATION ERROR:", error);
    return NextResponse.json(
      { error: "Ошибка создания приглашения" },
      { status: 400 }
    );
  }
}
