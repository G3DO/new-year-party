import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";

export async function POST(request: NextRequest) {
  try {
    const { code } = await request.json();
    const secret = process.env.CREATOR_ACCESS_CODE;

    if (!secret || typeof code !== "string") {
      return NextResponse.json(
        { error: "Неверный код" },
        { status: 401 }
      );
    }

    const supplied = Buffer.from(code);
    const expected = Buffer.from(secret);

    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    ) {
      return NextResponse.json(
        { error: "Неверный код" },
        { status: 401 }
      );
    }

    const expires = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7;
    const payload = `creator:${expires}`;
    const signature = createHmac("sha256", secret)
      .update(payload)
      .digest("hex");

    const response = NextResponse.json({ success: true });

    response.cookies.set("creator_session", `${payload}:${signature}`, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
  console.error("CREATOR LOGIN ERROR:", error);
    return NextResponse.json(
      { error: "Не удалось выполнить вход" },
      { status: 400 }
    );
  }
}