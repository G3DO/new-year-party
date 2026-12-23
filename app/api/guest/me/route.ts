
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { authenticated: false, error: "Доступ в комнату не разрешён" },
        { status: 401 }
      );
    }

    return NextResponse.json({
      authenticated: true,
      participant,
    });
  } catch (error) {
    console.error("GUEST AUTH ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка проверки доступа" },
      { status: 500 }
    );
  }
}
