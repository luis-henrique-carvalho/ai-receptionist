import { NextResponse } from "next/server";
import { z } from "zod";
import { runReceptionistTurn } from "@/modules/ai/service";
import { loadChatState } from "@/modules/conversations/chat-state";
import {
  createConversation,
  getConversation,
  recordMessage,
} from "@/modules/conversations/service";
import {
  attachVisitorSessionCookie,
  readVisitorSessionFromRequest,
} from "@/modules/conversations/visitor-session";
import { getOrganizationBySlug, OrganizationNotFoundError } from "@/modules/organizations/service";

const PostChatBodySchema = z.object({
  message: z.string().trim().min(1, "Message is required").max(2000),
  organizationSlug: z.string().trim().min(1).optional().default("salao-ambar"),
});

/**
 * Returns the current visitor conversation state or initial demo catalog for the requested organization.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const organizationSlug = url.searchParams.get("organizationSlug")?.trim() || "salao-ambar";
    const organization = await getOrganizationBySlug(organizationSlug);
    const session = readVisitorSessionFromRequest(request);

    const conversationId =
      session && session.organizationId === organization.id ? session.conversationId : null;

    const state = await loadChatState({ organization, conversationId });
    return NextResponse.json(state, { status: 200 });
  } catch (error) {
    if (error instanceof OrganizationNotFoundError) {
      return NextResponse.json(
        { errorCode: error.code, message: "Estabelecimento não encontrado." },
        { status: 404 },
      );
    }

    console.error("[GET /api/chat] Unexpected error:", error);
    return NextResponse.json(
      { errorCode: "INTERNAL_ERROR", message: "Erro ao carregar estado da conversa." },
      { status: 500 },
    );
  }
}

/**
 * Processes a customer message turn, runs the AI receptionist, persists messages and trace,
 * and issues/refreshes the HTTP-only signed visitor session cookie.
 */
export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { errorCode: "INVALID_JSON", message: "Corpo JSON inválido." },
      { status: 400 },
    );
  }

  const parsedBody = PostChatBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        errorCode: "VALIDATION_ERROR",
        message: "Informe uma mensagem válida para continuar.",
        issues: parsedBody.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const organization = await getOrganizationBySlug(parsedBody.data.organizationSlug);
    const session = readVisitorSessionFromRequest(request);

    let conversationId: string | null = null;
    if (session && session.organizationId === organization.id) {
      const existing = await getConversation(organization.id, session.conversationId);
      if (existing) {
        conversationId = existing.id;
      }
    }

    if (!conversationId) {
      const created = await createConversation({ organizationId: organization.id });
      conversationId = created.id;
    }

    await recordMessage({
      organizationId: organization.id,
      conversationId,
      role: "customer",
      content: parsedBody.data.message,
    });

    const turnResult = await runReceptionistTurn({
      organizationId: organization.id,
      conversationId,
      message: parsedBody.data.message,
    });

    await recordMessage({
      organizationId: organization.id,
      conversationId,
      role: "assistant",
      content: turnResult.reply,
      offerIds: turnResult.offerIds.length > 0 ? turnResult.offerIds : null,
      trace: turnResult.trace,
    });

    const state = await loadChatState({ organization, conversationId });
    const response = NextResponse.json(state, { status: 200 });
    return attachVisitorSessionCookie(response, {
      organizationId: organization.id,
      conversationId,
    });
  } catch (error) {
    if (error instanceof OrganizationNotFoundError) {
      return NextResponse.json(
        { errorCode: error.code, message: "Estabelecimento não encontrado." },
        { status: 404 },
      );
    }

    console.error("[POST /api/chat] Unexpected error:", error);
    return NextResponse.json(
      { errorCode: "INTERNAL_ERROR", message: "Não foi possível processar sua mensagem." },
      { status: 500 },
    );
  }
}
