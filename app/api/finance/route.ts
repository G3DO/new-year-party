
import { NextRequest, NextResponse } from "next/server";
import { getApprovedGuest } from "@/lib/guest-session";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const [{ data: contributions, error: contributionsError }, { data: expenses, error: expensesError }] =
      await Promise.all([
        supabaseAdmin
          .from("contributions")
          .select("*, participants(nickname, avatar_url)")
          .order("created_at", { ascending: false }),
        supabaseAdmin
          .from("expenses")
          .select("*, participants(nickname, avatar_url)")
          .order("created_at", { ascending: false }),
      ]);

    if (contributionsError || expensesError) {
      throw contributionsError || expensesError;
    }

    const totalContributions = (contributions || []).reduce(
      (sum, item) => sum + Number(item.amount), 0
    );

    const totalExpenses = (expenses || []).reduce(
      (sum, item) => sum + Number(item.amount), 0
    );

    return NextResponse.json({
      contributions: contributions || [],
      expenses: expenses || [],
      summary: {
        totalContributions,
        totalExpenses,
        balance: totalContributions - totalExpenses,
      },
    });
  } catch (error) {
    console.error("FINANCE GET ERROR:", error);
    return NextResponse.json(
      { error: "Не удалось загрузить финансы" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const participant = await getApprovedGuest(request);

    if (!participant) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
    }

    const body = await request.json();
    const type = body.type;
    const amount = Number(body.amount);
    const description = typeof body.description === "string"
      ? body.description.trim()
      : "";

    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
      return NextResponse.json(
        { error: "Укажи корректную сумму" },
        { status: 400 }
      );
    }

    if (type === "contribution") {
      const { data, error } = await supabaseAdmin
        .from("contributions")
        .insert({
          participant_id: participant.id,
          amount,
          description,
        })
        .select("*, participants(nickname, avatar_url)")
        .single();

      if (error) throw error;

      return NextResponse.json({ success: true, item: data });
    }

    if (type === "expense") {
      const category = typeof body.category === "string"
        ? body.category.trim()
        : "";

      if (!category || category.length > 50) {
        return NextResponse.json(
          { error: "Укажи категорию расхода" },
          { status: 400 }
        );
      }

      if (!description || description.length > 300) {
        return NextResponse.json(
          { error: "Добавь описание расхода (до 300 символов)" },
          { status: 400 }
        );
      }

      const receiptUrl = typeof body.receipt_url === "string"
        ? body.receipt_url.trim()
        : "";

      if (
        receiptUrl &&
        (!receiptUrl.startsWith("https://") || receiptUrl.length > 2000)
      ) {
        return NextResponse.json(
          { error: "Некорректная ссылка на чек" },
          { status: 400 }
        );
      }

      const { data, error } = await supabaseAdmin
        .from("expenses")
        .insert({
          participant_id: participant.id,
          amount,
          category,
          description,
          receipt_url: receiptUrl || null,
        })
        .select("*, participants(nickname, avatar_url)")
        .single();

      if (error) throw error;

      return NextResponse.json({ success: true, item: data });
    }

    return NextResponse.json(
      { error: "Неизвестный тип операции" },
      { status: 400 }
    );
  } catch (error) {
    console.error("FINANCE POST ERROR:", error);
    return NextResponse.json(
      { error: "Не удалось сохранить операцию" },
      { status: 500 }
    );
  }
}
