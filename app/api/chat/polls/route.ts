
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Необходима авторизация" },
        { status: 401 }
      );
    }

    const { data: polls, error: pollsError } = await supabaseAdmin
      .from("chat_polls")
      .select("id, author_id, question, created_at, closed_at")
      .order("created_at", { ascending: false })
      .limit(100);

    if (pollsError) {
      console.error("Chat polls GET error:", pollsError);
      return NextResponse.json(
        { error: "Не удалось загрузить опросы" },
        { status: 500 }
      );
    }

    const pollIds = (polls ?? []).map((poll) => poll.id);

    if (pollIds.length === 0) {
      return NextResponse.json({ polls: [] });
    }

    const [
      { data: options, error: optionsError },
      { data: votes, error: votesError },
    ] = await Promise.all([
      supabaseAdmin
        .from("chat_poll_options")
        .select("id, poll_id, option_text, position")
        .in("poll_id", pollIds)
        .order("position", { ascending: true }),

      supabaseAdmin
        .from("chat_poll_votes")
        .select("id, poll_id, option_id, participant_id, created_at")
        .in("poll_id", pollIds),
    ]);

    if (optionsError || votesError) {
      console.error(
        "Chat polls data error:",
        optionsError || votesError
      );

      return NextResponse.json(
        { error: "Не удалось загрузить данные опросов" },
        { status: 500 }
      );
    }

    const participantIds = [
      ...new Set([
        ...(polls ?? []).map((poll) => poll.author_id),
        ...(votes ?? []).map((vote) => vote.participant_id),
      ]),
    ];

    const { data: participants, error: participantsError } =
      await supabaseAdmin
        .from("participants")
        .select("id, nickname, avatar_url")
        .in("id", participantIds);

    if (participantsError) {
      console.error(
        "Chat polls participants error:",
        participantsError
      );

      return NextResponse.json(
        { error: "Не удалось загрузить участников опросов" },
        { status: 500 }
      );
    }

    const participantMap = new Map(
      (participants ?? []).map((item) => [
        item.id,
        {
          id: item.id,
          nickname: item.nickname,
          avatarUrl: item.avatar_url,
        },
      ])
    );

    const result = (polls ?? []).map((poll) => {
      const pollVotes = (votes ?? []).filter(
        (vote) => vote.poll_id === poll.id
      );

      const myVote = pollVotes.find(
        (vote) => vote.participant_id === participant.id
      );

      const pollOptions = (options ?? [])
        .filter((option) => option.poll_id === poll.id)
        .map((option) => {
          const optionVotes = pollVotes.filter(
            (vote) => vote.option_id === option.id
          );

          const voters = optionVotes
            .map((vote) => participantMap.get(vote.participant_id))
            .filter(
              (voter): voter is NonNullable<typeof voter> =>
                voter !== undefined
            );

          return {
            id: option.id,
            text: option.option_text,
            position: option.position,
            votes: optionVotes.length,
            voters,
          };
        });

      const author = participantMap.get(poll.author_id);

      return {
        id: poll.id,
        authorId: poll.author_id,
        authorName: author?.nickname ?? "Участник",
        authorAvatar: author?.avatarUrl ?? null,
        question: poll.question,
        createdAt: poll.created_at,
        closedAt: poll.closed_at,
        isAuthor: poll.author_id === participant.id,
        myVote: myVote?.option_id ?? null,
        totalVotes: pollVotes.length,
        options: pollOptions,
      };
    });

    return NextResponse.json({ polls: result });
  } catch (error) {
    console.error("Chat polls GET unexpected error:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Необходима авторизация" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);

    if (
      !body ||
      typeof body.question !== "string" ||
      !Array.isArray(body.options)
    ) {
      return NextResponse.json(
        { error: "Проверьте вопрос и варианты ответа" },
        { status: 400 }
      );
    }

    const question = body.question.trim();

    const options = body.options.map((option: unknown) =>
      typeof option === "string" ? option.trim() : ""
    );

    if (question.length < 1 || question.length > 200) {
      return NextResponse.json(
        { error: "Вопрос должен содержать от 1 до 200 символов" },
        { status: 400 }
      );
    }

    if (
      options.length < 2 ||
      options.length > 6 ||
      options.some(
        (option: string) =>
          option.length < 1 || option.length > 120
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Добавьте от 2 до 6 вариантов длиной до 120 символов",
        },
        { status: 400 }
      );
    }

    const normalizedOptions = options.map((option: string) =>
      option.toLocaleLowerCase("ru").trim()
    );

    if (
      new Set(normalizedOptions).size !==
      normalizedOptions.length
    ) {
      return NextResponse.json(
        { error: "Варианты ответа не должны повторяться" },
        { status: 400 }
      );
    }

    const { data: pollId, error } = await supabaseAdmin.rpc(
      "create_chat_poll",
      {
        p_question: question,
        p_options: options,
        p_author_id: participant.id,
      }
    );

    if (error || !pollId) {
      console.error("Chat poll creation error:", error);

      return NextResponse.json(
        { error: "Не удалось создать опрос" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      pollId,
    });
  } catch (error) {
    console.error("Chat polls POST unexpected error:", error);

    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}
