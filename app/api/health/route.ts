
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET() {
  const { error } = await supabaseAdmin
    .from("participants")
    .select("id")
    .limit(1);

  if (error) {
    console.error("Supabase connection error:", error.message);

    return NextResponse.json(
      { connected: false },
      { status: 500 }
    );
  }

  return NextResponse.json({ connected: true });
}
