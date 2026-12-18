import { NextResponse } from "next/server";
import { clearVisitorSessionCookie } from "@/modules/conversations/visitor-session";

/**
 * Clears the visitor session cookie so the user can start a clean local conversation.
 */
export async function POST() {
  const response = NextResponse.json({ ok: true }, { status: 200 });
  return clearVisitorSessionCookie(response);
}
