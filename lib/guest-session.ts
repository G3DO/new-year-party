
import "server-only";

import { NextRequest } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

function isCreatorSession(request: NextRequest) {
  const secret = process.env.CREATOR_ACCESS_CODE;
  const session = request.cookies.get("creator_session")?.value;

  if (!secret || !session) return false;

  const parts = session.split(":");
  if (parts.length !== 3 || parts[0] !== "creator") return false;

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

export async function getApprovedGuest(request: NextRequest) {
  try {
    const secret = process.env.CREATOR_ACCESS_CODE;
    const session = request.headers.get("x-guest-session");

    // Сначала проверяем персональную сессию участника.
    if (session) {
      if (!secret) return null;

      const parts = session.split(":");

      if (parts.length !== 4 || parts[0] !== "guest") {
        return null;
      }

      const participantId = parts[1];
      const expires = Number(parts[2]);

      if (
        !participantId ||
        !Number.isSafeInteger(expires) ||
        expires <= Math.floor(Date.now() / 1000)
      ) {
        return null;
      }

      const payload = `guest:${participantId}:${parts[2]}`;

      const expected = createHmac("sha256", secret)
        .update(payload)
        .digest("hex");

      const actualBuffer = Buffer.from(parts[3], "hex");
      const expectedBuffer = Buffer.from(expected, "hex");

      if (
        actualBuffer.length !== expectedBuffer.length ||
        !timingSafeEqual(actualBuffer, expectedBuffer)
      ) {
        return null;
      }

      const { data: participant, error } = await supabaseAdmin
        .from("participants")
        .select("id, nickname, avatar_url, role, status")
        .eq("id", participantId)
        .maybeSingle();

      if (
        error ||
        !participant ||
        participant.status !== "approved" ||
        participant.role === "CREATOR"
      ) {
        return null;
      }

      return participant;
    }

    // Если персонального токена нет, проверяем создателя.
    if (isCreatorSession(request)) {
      const { data: creator, error } = await supabaseAdmin
        .from("participants")
        .select("id, nickname, avatar_url, role, status")
        .eq("role", "CREATOR")
        .eq("status", "approved")
        .maybeSingle();

      if (error || !creator) return null;

      return creator;
    }

    return null;
  } catch (error) {
    console.error("GUEST SESSION ERROR:", error);
    return null;
  }
}
