import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: NextRequest) {
  try {
    const reviewer = await getApprovedGuest(request);

    if (!reviewer) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    if (!["CREATOR", "SUPPORT"].includes(reviewer.role)) {
      return NextResponse.json(
        { error: "Проверять ответы может только Creator или Support" },
        { status: 403 }
      );
    }

    const body = await request.json();

    const answerId =
      typeof body.answerId === "string" ? body.answerId : "";

    const decision =
      typeof body.decision === "string" ? body.decision : "";

    if (!answerId || !["approve", "reject"].includes(decision)) {
      return NextResponse.json(
        { error: "Необходимо указать ответ и решение" },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin.rpc(
      "review_challenge_answer",
      {
        p_answer_id: answerId,
        p_reviewer_id: reviewer.id,
        p_is_correct: decision === "approve",
      }
    );

    if (error) {
      console.error("CHALLENGE ANSWER REVIEW RPC ERROR:", error);

      const message = error.message || "";

      if (message.includes("ANSWER_NOT_FOUND")) {
        return NextResponse.json(
          { error: "Ответ не найден" },
          { status: 404 }
        );
      }

      if (message.includes("OWN_ANSWER")) {
        return NextResponse.json(
          { error: "Нельзя проверять собственный ответ" },
          { status: 403 }
        );
      }

      if (message.includes("ALREADY_REVIEWED")) {
        return NextResponse.json(
          { error: "Этот ответ уже проверен" },
          { status: 409 }
        );
      }

      if (message.includes("INVALID_QUESTION")) {
        return NextResponse.json(
          { error: "Этот ответ не требует ручной проверки" },
          { status: 409 }
        );
      }

      return NextResponse.json(
        { error: "Не удалось проверить ответ и начислить баллы" },
        { status: 500 }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("CHALLENGE ANSWER REVIEW API ERROR:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}