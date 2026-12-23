
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";


const MAX_FILE_SIZE = 10 * 1024 * 1024;

const allowedTypes: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function getImageType(buffer: Buffer): string | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    )
  ) {
    return "image/png";
  }

  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json(
        { error: "Нет доступа" },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Выбери фотографию" },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "Размер фотографии должен быть от 1 байта до 10 МБ" },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detectedType = getImageType(buffer);

    if (
      !detectedType ||
      !allowedTypes[detectedType] ||
      file.type !== detectedType
    ) {
      return NextResponse.json(
        { error: "Разрешены только настоящие JPG, PNG и WebP фотографии" },
        { status: 400 }
      );
    }

    const extension = allowedTypes[detectedType];
    const fileName = `${participant.id}/${randomUUID()}.${extension}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from("dish-photos")
      .upload(fileName, buffer, {
        contentType: detectedType,
        cacheControl: "31536000",
        upsert: false,
      });

    if (uploadError) {
      console.error("DISH PHOTO UPLOAD ERROR:", uploadError.message);

      return NextResponse.json(
        { error: "Не удалось загрузить фотографию" },
        { status: 500 }
      );
    }

    const { data } = supabaseAdmin.storage
      .from("dish-photos")
      .getPublicUrl(fileName);

    return NextResponse.json({
      success: true,
      photo_url: data.publicUrl,
    });
  } catch (error) {
    console.error("DISH PHOTO ERROR:", error);

    return NextResponse.json(
      { error: "Ошибка загрузки фотографии" },
      { status: 500 }
    );
  }
}
