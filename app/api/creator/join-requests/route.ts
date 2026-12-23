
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

export async function GET(request: NextRequest) {
  if (!isCreator(request)) {
    return NextResponse.json(
      { error: "Нет доступа" },
      { status: 401 }
    );
  }

  const { data, error } = await supabaseAdmin
    .from("join_requests")
    .select(`
      id,
      status,
      requested_at,
      participant:participants!inner (
        id,
        nickname,
        avatar_url,
        role,
        status
      )
    `)
    .eq("status", "pending")
    .order("requested_at", { ascending: true });

  if (error) {
    console.error("JOIN REQUESTS ERROR:", error.message);

    return NextResponse.json(
      { error: "Не удалось загрузить заявки" },
      { status: 500 }
    );
  }

  return NextResponse.json({ requests: data });
}
