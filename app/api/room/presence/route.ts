
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

const ATTENDANCE_STATUSES = [
  "точно_буду",
  "пока_не_уверен",
  "не_смогу_прийти",
] as const;

// Фиксация первого входа в комнату.
export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const now = new Date().toISOString();

    const { data: existing, error: existingError } = await supabaseAdmin
      .from("room_presence")
      .select("participant_id, room_joined_at")
      .eq("participant_id", participant.id)
      .maybeSingle();

    if (existingError) {
      console.error("ROOM PRESENCE LOAD ERROR:", existingError);
      return NextResponse.json(
        { error: "Не удалось проверить присутствие в комнате" },
        { status: 500 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("room_presence")
      .upsert(
        {
          participant_id: participant.id,
          room_joined_at: existing?.room_joined_at ?? now,
          updated_at: now,
        },
        { onConflict: "participant_id" }
      )
      .select("participant_id, room_joined_at, updated_at")
      .single();

    if (error) {
      console.error("ROOM PRESENCE UPSERT ERROR:", error);
      return NextResponse.json(
        { error: "Не удалось обновить присутствие в комнате" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      participantId: data.participant_id,
      roomJoinedAt: data.room_joined_at,
      updatedAt: data.updated_at,
    });
  } catch (error) {
    console.error("ROOM PRESENCE POST ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}

// Получение списка участников комнаты и их статусов.
export async function GET(request: NextRequest) {
  try {
    const currentParticipant = await getApprovedGuest(request);

    if (!currentParticipant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const isCreator = currentParticipant.role === "CREATOR";

    const { data: presence, error: presenceError } = await supabaseAdmin
      .from("room_presence")
      .select(
        "participant_id, room_joined_at, attendance_status"
      )
      .order("room_joined_at", { ascending: true });

    if (presenceError) {
      console.error("ROOM PRESENCE LIST ERROR:", presenceError);
      return NextResponse.json(
        { error: "Не удалось загрузить участников" },
        { status: 500 }
      );
    }

    const participantIds = (presence ?? []).map(
      (item) => item.participant_id
    );

    if (participantIds.length === 0) {
      return NextResponse.json({ participants: [] });
    }

    const { data: people, error: peopleError } = await supabaseAdmin
      .from("participants")
      .select("id, nickname, avatar_url, role")
      .in("id", participantIds)
      .eq("status", "approved");

    if (peopleError) {
      console.error("ROOM PARTICIPANTS LIST ERROR:", peopleError);
      return NextResponse.json(
        { error: "Не удалось загрузить данные участников" },
        { status: 500 }
      );
    }

    const { data: hidden, error: hiddenError } = await supabaseAdmin
      .from("room_presence_hidden")
      .select("participant_id");

    if (hiddenError) {
      console.error("ROOM PRESENCE HIDDEN LOAD ERROR:", hiddenError);
      return NextResponse.json(
        { error: "Не удалось загрузить настройки списка" },
        { status: 500 }
      );
    }

    const hiddenIds = new Set(
      (hidden ?? []).map((item) => item.participant_id)
    );

    const presenceById = new Map(
      (presence ?? []).map((item) => [
        item.participant_id,
        item,
      ])
    );

    const peopleById = new Map(
      (people ?? []).map((person) => [person.id, person])
    );

    const participants = (presence ?? [])
      .map((item) => {
        const person = peopleById.get(item.participant_id);

        if (!person) return null;

        return {
          id: person.id,
          nickname: person.nickname,
          avatar_url: person.avatar_url,
          role: person.role,
          hidden: hiddenIds.has(person.id),
          room_joined_at: item.room_joined_at,
          attendance_status: item.attendance_status ?? null,
        };
      })
      .filter((person) => person !== null)
      .filter((person) => isCreator || !person.hidden);

    return NextResponse.json({ participants });
  } catch (error) {
    console.error("ROOM PRESENCE GET ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}

// Изменение статуса посещения или управление видимостью участника.
export async function PATCH(request: NextRequest) {
  try {
    const currentParticipant = await getApprovedGuest(request);

    if (!currentParticipant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    const body = await request.json();

    // Участник может менять только собственный статус.
    if (
      Object.prototype.hasOwnProperty.call(body, "attendanceStatus")
    ) {
      const attendanceStatus = body.attendanceStatus;

      if (
        attendanceStatus !== null &&
        !ATTENDANCE_STATUSES.includes(attendanceStatus)
      ) {
        return NextResponse.json(
          { error: "Некорректный статус посещения" },
          { status: 400 }
        );
      }

      const { data, error } = await supabaseAdmin
        .from("room_presence")
        .update({
          attendance_status: attendanceStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("participant_id", currentParticipant.id)
        .select("participant_id, attendance_status")
        .maybeSingle();

      if (error) {
        console.error("ROOM ATTENDANCE UPDATE ERROR:", error);
        return NextResponse.json(
          { error: "Не удалось сохранить статус посещения" },
          { status: 500 }
        );
      }

      if (!data) {
        return NextResponse.json(
          { error: "Сначала необходимо войти в комнату" },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        attendanceStatus: data.attendance_status,
      });
    }

    // Скрытие и восстановление участников — только для CREATOR.
    if (currentParticipant.role !== "CREATOR") {
      return NextResponse.json(
        { error: "Недостаточно прав" },
        { status: 403 }
      );
    }

    const participantId = body?.participantId;
    const hidden = body?.hidden;

    if (
      typeof participantId !== "string" ||
      !participantId.trim() ||
      typeof hidden !== "boolean"
    ) {
      return NextResponse.json(
        { error: "Некорректные данные" },
        { status: 400 }
      );
    }

    if (participantId === currentParticipant.id && hidden) {
      return NextResponse.json(
        { error: "Нельзя скрыть CREATOR" },
        { status: 400 }
      );
    }

    if (hidden) {
      const { error } = await supabaseAdmin
        .from("room_presence_hidden")
        .upsert(
          { participant_id: participantId },
          { onConflict: "participant_id" }
        );

      if (error) {
        console.error("ROOM PRESENCE HIDE ERROR:", error);
        return NextResponse.json(
          { error: "Не удалось скрыть участника" },
          { status: 500 }
        );
      }
    } else {
      const { error } = await supabaseAdmin
        .from("room_presence_hidden")
        .delete()
        .eq("participant_id", participantId);

      if (error) {
        console.error("ROOM PRESENCE RESTORE ERROR:", error);
        return NextResponse.json(
          { error: "Не удалось восстановить участника" },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("ROOM PRESENCE PATCH ERROR:", error);
    return NextResponse.json(
      { error: "Внутренняя ошибка сервера" },
      { status: 500 }
    );
  }
}
