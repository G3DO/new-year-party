
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

// Загрузка идей
export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const { data: ideas, error } = await supabaseAdmin
      .from("activity_ideas")
      .select(`
        id,
        participant_id,
        title,
        description,
        status,
        created_at,
        updated_at,
        creator:participants!activity_ideas_participant_id_fkey(
          nickname,
          avatar_url
        )
      `)
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("IDEAS LOAD ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось загрузить идеи" },
        { status: 500 }
      );
    }

    const ideaIds = (ideas || []).map((idea) => idea.id);

    let voteCounts: Record<string, number> = {};
    let myVoteIds = new Set<string>();

    if (ideaIds.length > 0) {
      // Получаем общее количество голосов
      const { data: counts, error: countsError } = await supabaseAdmin
        .from("activity_idea_vote_counts")
        .select("idea_id, vote_count")
        .in("idea_id", ideaIds);

      if (countsError) {
        console.error("IDEA VOTES LOAD ERROR:", countsError);
        return NextResponse.json(
          { error: "Не удалось загрузить голоса" },
          { status: 500 }
        );
      }

      voteCounts = Object.fromEntries(
        (counts || []).map((item) => [
          item.idea_id,
          item.vote_count,
        ])
      );

      // Получаем только голоса текущего участника
      const { data: myVotes, error: myVotesError } = await supabaseAdmin
        .from("activity_idea_votes")
        .select("idea_id")
        .eq("participant_id", participant.id)
        .in("idea_id", ideaIds);

      if (myVotesError) {
        console.error("MY IDEA VOTES LOAD ERROR:", myVotesError);
        return NextResponse.json(
          { error: "Не удалось загрузить ваши голоса" },
          { status: 500 }
        );
      }

      myVoteIds = new Set(
        (myVotes || []).map((vote) => vote.idea_id)
      );
    }

    return NextResponse.json({
      ideas: (ideas || []).map((idea) => ({
        ...idea,
        vote_count: voteCounts[idea.id] || 0,
        my_vote: myVoteIds.has(idea.id),
      })),
    });
  } catch (error) {
    console.error("IDEAS GET ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}

// Создание идеи
export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const body = await request.json();

    const title =
      typeof body.title === "string" ? body.title.trim() : "";

    const description =
      typeof body.description === "string"
        ? body.description.trim()
        : "";

    if (title.length < 1 || title.length > 150) {
      return NextResponse.json(
        { error: "Название должно содержать от 1 до 150 символов" },
        { status: 400 }
      );
    }

    if (description.length > 1000) {
      return NextResponse.json(
        { error: "Описание не должно превышать 1000 символов" },
        { status: 400 }
      );
    }

    const { data: idea, error } = await supabaseAdmin
      .from("activity_ideas")
      .insert({
        participant_id: participant.id,
        title,
        description,
      })
      .select(`
        id,
        participant_id,
        title,
        description,
        status,
        created_at,
        updated_at,
        creator:participants!activity_ideas_participant_id_fkey(
          nickname,
          avatar_url
        )
      `)
      .single();

    if (error || !idea) {
      console.error("IDEA CREATE ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось создать идею" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        idea: {
          ...idea,
          vote_count: 0,
          my_vote: false,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("IDEA POST ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка" },
      { status: 500 }
    );
  }
}
