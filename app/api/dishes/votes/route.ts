import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("dish_votes")
      .select("id, dish_id, participant_id");

    if (error) {
      console.error("DISH VOTES LOAD ERROR:", error.message);

      return NextResponse.json(
        { error: "Не удалось загрузить голоса" },
        { status: 500 }
      );
    }

    const votes = data || [];

    const counts: Record<string, number> = {};
    const myVotes: string[] = [];

    for (const vote of votes) {
      counts[vote.dish_id] = (counts[vote.dish_id] || 0) + 1;

      if (vote.participant_id === participant.id) {
        myVotes.push(vote.dish_id);
      }
    }

    return NextResponse.json({
      counts,
      myVotes,
    });
  } catch (error) {
    console.error("DISH VOTES GET ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка загрузки голосов" },
      { status: 500 }
    );
  }
}