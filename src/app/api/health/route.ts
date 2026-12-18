import { NextResponse } from "next/server";
import { getPgClient } from "@/db";

export async function GET() {
  try {
    const client = getPgClient();
    await client`SELECT 1`;
    return NextResponse.json({ ok: true, database: "ok" });
  } catch (error) {
    console.error("Erro no healthcheck:", error);
    return NextResponse.json({ ok: false, database: "error" }, { status: 500 });
  }
}
