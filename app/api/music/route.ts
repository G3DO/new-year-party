
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const platforms = ["spotify", "youtube", "vk", "yandex", "other"];

function normalize(value: string) {
  return value
    .trim()
    .toLocaleLowerCase()
    .replace(/\s+/g, " ");
}

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа к музыкальному разделу" },
        { status: 401 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("music_suggestions")
      .select(`
        *,
        participants (
          nickname,
          avatar_url
        ),
        music_votes (
          participant_id
        )
      `)
      .eq("status", "approved");

    if (error) {
      console.error("MUSIC GET ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось загрузить музыку" },
        { status: 500 }
      );
    }

    const suggestions = (data || [])
      .map((track) => ({
        ...track,
        vote_count: track.music_votes?.length || 0,
        my_vote: (track.music_votes || []).some(
          (vote: { participant_id: string }) =>
            vote.participant_id === participant.id
        ),
      }))
      .sort((a, b) => {
        if (b.vote_count !== a.vote_count) {
          return b.vote_count - a.vote_count;
        }

        return (
          new Date(b.created_at).getTime() -
          new Date(a.created_at).getTime()
        );
      });

    return NextResponse.json({ suggestions });
  } catch (error) {
    console.error("MUSIC GET ERROR:", error);
    return NextResponse.json(
      { error: "Ошибка загрузки музыки" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа к музыкальному разделу" },
        { status: 401 }
      );
    }

    const body = await request.json();

    const title =
      typeof body.title === "string" ? body.title.trim() : "";

    const artist =
      typeof body.artist === "string" ? body.artist.trim() : "";

    const link =
      typeof body.link === "string" ? body.link.trim() : "";

    const platform =
      typeof body.platform === "string" ? body.platform : "other";

    const allowDuplicate = body.allow_duplicate === true;

    if (!title || title.length > 150) {
      return NextResponse.json(
        { error: "Название трека должно содержать от 1 до 150 символов" },
        { status: 400 }
      );
    }

    if (!artist || artist.length > 150) {
      return NextResponse.json(
        { error: "Имя исполнителя должно содержать от 1 до 150 символов" },
        { status: 400 }
      );
    }

    if (!platforms.includes(platform)) {
      return NextResponse.json(
        { error: "Неизвестная музыкальная платформа" },
        { status: 400 }
      );
    }

    if (link) {
      try {
        const parsed = new URL(link);

        if (!["http:", "https:"].includes(parsed.protocol)) {
          throw new Error("Invalid protocol");
        }
      } catch {
        return NextResponse.json(
          { error: "Укажи корректную ссылку на трек" },
          { status: 400 }
        );
      }
    }

    // Проверяем дубликаты по названию и исполнителю.
    if (!allowDuplicate) {
      const { data: existingTracks, error: duplicateError } =
        await supabaseAdmin
          .from("music_suggestions")
          .select("id, title, artist")
          .eq("status", "approved");

      if (duplicateError) {
        console.error("MUSIC DUPLICATE ERROR:", duplicateError);
        return NextResponse.json(
          { error: "Не удалось проверить повторные предложения" },
          { status: 500 }
        );
      }

      const duplicate = (existingTracks || []).find(
        (track) =>
          normalize(track.title) === normalize(title) &&
          normalize(track.artist) === normalize(artist)
      );

      if (duplicate) {
        return NextResponse.json(
          {
            duplicate: true,
            existing: duplicate,
            message:
              "Похоже, этот трек уже есть в списке. Можно проголосовать за существующее предложение.",
          },
          { status: 409 }
        );
      }
    }

    const { data: suggestion, error } = await supabaseAdmin
      .from("music_suggestions")
      .insert({
        participant_id: participant.id,
        title,
        artist,
        link: link || null,
        platform,
        status: "approved",
      })
      .select()
      .single();

    if (error) {
      console.error("MUSIC POST ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось добавить трек" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        suggestion,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("MUSIC POST ERROR:", error);
    return NextResponse.json(
      { error: "Ошибка добавления трека" },
      { status: 500 }
    );
  }
}
