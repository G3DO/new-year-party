
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();

    if (typeof body.voted !== "boolean") {
      return NextResponse.json(
        { error: "Не указано состояние голоса" },
        { status: 400 }
      );
    }

    const { data: dish, error: dishError } = await supabaseAdmin
      .from("dishes")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();

    if (dishError || !dish) {
      return NextResponse.json(
        { error: "Блюдо не найдено" },
        { status: 404 }
      );
    }

    if (dish.status === "rejected") {
      return NextResponse.json(
        { error: "За отклонённое блюдо голосовать нельзя" },
        { status: 400 }
      );
    }

    if (body.voted) {
      const { error } = await supabaseAdmin
        .from("dish_votes")
        .upsert(
          {
            dish_id: id,
            participant_id: participant.id,
          },
          {
            onConflict: "dish_id,participant_id",
            ignoreDuplicates: true,
          }
        );

      if (error) throw error;
    } else {
      const { error } = await supabaseAdmin
        .from("dish_votes")
        .delete()
        .eq("dish_id", id)
        .eq("participant_id", participant.id);

      if (error) throw error;
    }

    return NextResponse.json({
      success: true,
      voted: body.voted,
    });
  } catch (error) {
    console.error("DISH VOTE ERROR:", error);

    return NextResponse.json(
      { error: "Не удалось изменить голос" },
      { status: 500 }
    );
  }
}
