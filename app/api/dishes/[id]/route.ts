
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function getPhotoPath(photoUrl: string, participantId: string): string | null {
  try {
    const url = new URL(photoUrl);
    const marker = "/storage/v1/object/public/dish-photos/";

    const index = url.pathname.indexOf(marker);

    if (index === -1) return null;

    const path = decodeURIComponent(
      url.pathname.slice(index + marker.length)
    );

    if (
      !path.startsWith(`${participantId}/`) ||
      path.split("/").includes("..")
    ) {
      return null;
    }

    return path;
  } catch {
    return null;
  }
}

export async function DELETE(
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

    const { data: dish, error: findError } = await supabaseAdmin
      .from("dishes")
      .select("id, participant_id, photo_url")
      .eq("id", id)
      .maybeSingle();

    if (findError) {
      console.error("DISH DELETE FIND ERROR:", findError.message);

      return NextResponse.json(
        { error: "Не удалось найти блюдо" },
        { status: 500 }
      );
    }

    if (!dish) {
      return NextResponse.json(
        { error: "Блюдо не найдено" },
        { status: 404 }
      );
    }

    if (dish.participant_id !== participant.id) {
      return NextResponse.json(
        { error: "Ты можешь удалить только своё блюдо" },
        { status: 403 }
      );
    }

    const { error: votesError } = await supabaseAdmin
      .from("dish_votes")
      .delete()
      .eq("dish_id", id);

    if (votesError) {
      console.error("DISH VOTES DELETE ERROR:", votesError.message);

      return NextResponse.json(
        { error: "Не удалось удалить голоса за блюдо" },
        { status: 500 }
      );
    }

    const { data: deletedDish, error: deleteError } = await supabaseAdmin
      .from("dishes")
      .delete()
      .eq("id", id)
      .eq("participant_id", participant.id)
      .select("id")
      .maybeSingle();

    if (deleteError || !deletedDish) {
      console.error("DISH DELETE ERROR:", deleteError?.message);

      return NextResponse.json(
        { error: "Не удалось удалить блюдо" },
        { status: 500 }
      );
    }

    let photoDeleted = true;

    if (dish.photo_url) {
      const photoPath = getPhotoPath(
        dish.photo_url,
        participant.id
      );

      if (photoPath) {
        const { error: storageError } = await supabaseAdmin.storage
          .from("dish-photos")
          .remove([photoPath]);

        if (storageError) {
          photoDeleted = false;
          console.error(
            "DISH PHOTO DELETE ERROR:",
            storageError.message
          );
        }
      } else {
        photoDeleted = false;
        console.error(
          "DISH PHOTO PATH INVALID:",
          dish.photo_url
        );
      }
    }

    return NextResponse.json({
      success: true,
      photoDeleted,
    });
  } catch (error) {
    console.error("DISH DELETE ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка удаления блюда" },
      { status: 500 }
    );
  }
}
