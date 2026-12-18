import "dotenv/config";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { GET as getChatRoute, POST as postChatRoute } from "@/app/api/chat/route";
import { POST as confirmChatRoute } from "@/app/api/chat/confirm/route";
import { POST as resetChatRoute } from "@/app/api/chat/reset/route";
import type { ChatStateDTO } from "@/modules/conversations/schemas";
import {
  createVisitorSessionToken,
  VISITOR_SESSION_COOKIE_NAME,
} from "@/modules/conversations/visitor-session";
import { getLocalPartsInTimezone } from "@/modules/scheduling/rules";
import {
  cleanupTestConversations,
  ensureBaseSeed,
  SEED_IDS,
  SEED_SLUGS,
} from "../helpers/db-test-utils";

const REFERENCE_NOW_ISO = "2030-05-15T09:00:00-03:00"; // Wednesday; next Friday is 2030-05-17

function extractSessionCookieHeader(response: Response): string {
  const setCookie = response.headers.get("set-cookie");
  if (!setCookie) {
    throw new Error("Expected set-cookie header on response");
  }
  const firstSegment = setCookie.split(";")[0];
  if (!firstSegment || !firstSegment.startsWith(`${VISITOR_SESSION_COOKIE_NAME}=`)) {
    throw new Error(`Unexpected set-cookie header: ${setCookie}`);
  }
  return firstSegment;
}

describe("ai & chat local route handlers integration (PostgreSQL + AI_PROVIDER=mock)", () => {
  const createdConversationIds: string[] = [];
  let previousDemoReferenceNow: string | undefined;

  function trackConversation(state: ChatStateDTO) {
    if (state.conversation?.id && !createdConversationIds.includes(state.conversation.id)) {
      createdConversationIds.push(state.conversation.id);
    }
  }

  beforeAll(async () => {
    previousDemoReferenceNow = process.env.DEMO_REFERENCE_NOW;
    process.env.DEMO_REFERENCE_NOW = REFERENCE_NOW_ISO;
    await ensureBaseSeed();
  });

  afterEach(async () => {
    await cleanupTestConversations(createdConversationIds.splice(0));
  });

  afterAll(async () => {
    await cleanupTestConversations(createdConversationIds.splice(0));
    if (previousDemoReferenceNow === undefined) {
      delete process.env.DEMO_REFERENCE_NOW;
    } else {
      process.env.DEMO_REFERENCE_NOW = previousDemoReferenceNow;
    }
  });

  it("1) handles a typical PT-BR request, creates scoped offers, and persists RastroTurno", async () => {
    const postRes = await postChatRoute(
      new Request("http://localhost:3005/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Quero fazer as unhas na sexta de tarde, até R$ 80",
          organizationSlug: SEED_SLUGS.salaoAmbar,
        }),
      }),
    );

    expect(postRes.status).toBe(200);
    const cookieHeader = extractSessionCookieHeader(postRes);
    const state = (await postRes.json()) as ChatStateDTO;
    trackConversation(state);

    expect(state.conversation).not.toBeNull();
    expect(state.messages).toHaveLength(2);
    expect(state.messages[0]?.role).toBe("customer");
    expect(state.messages[1]?.role).toBe("assistant");
    expect(state.messages[1]?.trace).not.toBeNull();
    expect(state.messages[1]?.trace?.provedor).toBe("mock");
    expect(state.messages[1]?.trace?.efeitoReserva).toBe("nenhum");

    const toolNames = state.messages[1]?.trace?.ferramentas.map((t) => t.nome) ?? [];
    expect(toolNames).toContain("updatePreferences");
    expect(toolNames).toContain("checkAvailability");

    expect(state.offers.length).toBeGreaterThan(0);
    for (const offer of state.offers) {
      expect(offer.status).toBe("active");
      expect(offer.presentedPriceCents).toBeLessThanOrEqual(8000);
      const localParts = getLocalPartsInTimezone(
        new Date(offer.startsAt),
        state.organization.timezone,
      );
      expect(localParts.localDate).toBe("2030-05-17");
      expect(localParts.hour).toBeGreaterThanOrEqual(12);
      expect(localParts.hour).toBeLessThan(18);
    }

    const getRes = await getChatRoute(
      new Request(`http://localhost:3005/api/chat?organizationSlug=${SEED_SLUGS.salaoAmbar}`, {
        headers: { cookie: cookieHeader },
      }),
    );
    expect(getRes.status).toBe(200);
    const reloaded = (await getRes.json()) as ChatStateDTO;
    expect(reloaded.conversation?.id).toBe(state.conversation?.id);
    expect(reloaded.messages).toHaveLength(2);
    expect(reloaded.appointments).toHaveLength(0);
  });

  it("2) invalidates incompatible offers on preference change and rejects confirming an invalidated offer", async () => {
    const turn1Res = await postChatRoute(
      new Request("http://localhost:3005/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Quero Manicure Tradicional na sexta de tarde",
        }),
      }),
    );
    expect(turn1Res.status).toBe(200);
    const cookieHeader = extractSessionCookieHeader(turn1Res);
    const state1 = (await turn1Res.json()) as ChatStateDTO;
    trackConversation(state1);

    const oldOffer = state1.offers[0];
    expect(oldOffer).toBeDefined();
    expect(oldOffer?.serviceId).toBe(SEED_IDS.manicureTradicional);

    const turn2Res = await postChatRoute(
      new Request("http://localhost:3005/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify({
          message: "Na verdade, prefiro Manicure em Gel com a Camila",
        }),
      }),
    );
    expect(turn2Res.status).toBe(200);
    const state2 = (await turn2Res.json()) as ChatStateDTO;

    expect(state2.conversation?.version).toBeGreaterThan(state1.conversation!.version);

    const reloadedOldOffer = state2.offers.find((o) => o.id === oldOffer!.id);
    expect(reloadedOldOffer?.status).toBe("invalidated");

    const activeOffers = state2.offers.filter((o) => o.status === "active");
    expect(activeOffers.length).toBeGreaterThan(0);
    for (const offer of activeOffers) {
      expect(offer.serviceId).toBe(SEED_IDS.manicureEmGel);
      expect(offer.professionalId).toBe(SEED_IDS.camilaSouza);
    }

    const rejectRes = await confirmChatRoute(
      new Request("http://localhost:3005/api/chat/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify({
          offerId: oldOffer!.id,
          customerName: "Cliente Teste",
        }),
      }),
    );
    expect(rejectRes.status).toBe(400);
    const rejectBody = (await rejectRes.json()) as {
      errorCode: string;
      state: ChatStateDTO;
    };
    expect(rejectBody.errorCode).toBe("OFFER_INVALID");
    expect(rejectBody.state.appointments).toHaveLength(0);
    const lastMessage = rejectBody.state.messages[rejectBody.state.messages.length - 1];
    expect(lastMessage?.trace?.efeitoReserva).toBe("rejeitou");
  });

  it("3) returns transparent explanation without fabricating offers when budget has no matching service", async () => {
    const res = await postChatRoute(
      new Request("http://localhost:3005/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Quero fazer as unhas na sexta de tarde, até R$ 30",
        }),
      }),
    );

    expect(res.status).toBe(200);
    const state = (await res.json()) as ChatStateDTO;
    trackConversation(state);

    expect(state.offers).toHaveLength(0);
    const assistantMsg = state.messages[state.messages.length - 1];
    expect(assistantMsg?.offerIds).toBeNull();
    expect(assistantMsg?.content.toLowerCase()).toContain("30,00");
  });

  it("4) blocks textual confirmation, supports idempotent explicit confirmation, and rejects overlapping slot with SLOT_OCCUPIED (409)", async () => {
    // Conversation A: Manicure em Gel (60 min) with Camila on Friday afternoon
    const resA1 = await postChatRoute(
      new Request("http://localhost:3005/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Quero Manicure em Gel com a Camila na sexta de tarde",
        }),
      }),
    );
    expect(resA1.status).toBe(200);
    const cookieA = extractSessionCookieHeader(resA1);
    const stateA1 = (await resA1.json()) as ChatStateDTO;
    trackConversation(stateA1);

    // Attempt textual confirmation -> must NOT create any appointment
    const resATextConfirm = await postChatRoute(
      new Request("http://localhost:3005/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: cookieA,
        },
        body: JSON.stringify({
          message: "Quero esse, pode confirmar",
        }),
      }),
    );
    expect(resATextConfirm.status).toBe(200);
    const stateATextConfirm = (await resATextConfirm.json()) as ChatStateDTO;
    expect(stateATextConfirm.appointments).toHaveLength(0);
    const lastAssistantMsg = stateATextConfirm.messages[stateATextConfirm.messages.length - 1];
    expect(lastAssistantMsg?.content).toContain("Confirmar horário");

    // Conversation B: Manicure Tradicional (45 min) with Camila on Friday afternoon
    const resB1 = await postChatRoute(
      new Request("http://localhost:3005/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Quero Manicure Tradicional com a Camila na sexta de tarde",
        }),
      }),
    );
    expect(resB1.status).toBe(200);
    const cookieB = extractSessionCookieHeader(resB1);
    const stateB1 = (await resB1.json()) as ChatStateDTO;
    trackConversation(stateB1);

    const offerA1400 = stateA1.offers.find(
      (o) =>
        getLocalPartsInTimezone(new Date(o.startsAt), stateA1.organization.timezone).localTime ===
        "14:00",
    );
    const offerB1430 = stateB1.offers.find(
      (o) =>
        getLocalPartsInTimezone(new Date(o.startsAt), stateB1.organization.timezone).localTime ===
        "14:30",
    );
    expect(offerA1400).toBeDefined();
    expect(offerB1430).toBeDefined();

    // Explicit confirmation for A at 14:00-15:00
    const confirmARes = await confirmChatRoute(
      new Request("http://localhost:3005/api/chat/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: cookieA,
        },
        body: JSON.stringify({
          offerId: offerA1400!.id,
          customerName: "Maria Silva",
        }),
      }),
    );
    expect(confirmARes.status).toBe(200);
    const confirmABody = (await confirmARes.json()) as {
      outcome: string;
      state: ChatStateDTO;
    };
    expect(confirmABody.outcome).toBe("created");
    expect(confirmABody.state.appointments).toHaveLength(1);
    expect(confirmABody.state.appointments[0]?.customerName).toBe("Maria Silva");
    expect(
      confirmABody.state.messages[confirmABody.state.messages.length - 1]?.trace?.efeitoReserva,
    ).toBe("gravou");

    // Idempotent repeat of confirmation A
    const repeatARes = await confirmChatRoute(
      new Request("http://localhost:3005/api/chat/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: cookieA,
        },
        body: JSON.stringify({
          offerId: offerA1400!.id,
          customerName: "Maria Silva",
        }),
      }),
    );
    expect(repeatARes.status).toBe(200);
    const repeatABody = (await repeatARes.json()) as {
      outcome: string;
      state: ChatStateDTO;
    };
    expect(repeatABody.outcome).toBe("reused");
    expect(repeatABody.state.appointments).toHaveLength(1);
    expect(
      repeatABody.state.messages[repeatABody.state.messages.length - 1]?.trace?.efeitoReserva,
    ).toBe("reutilizou");

    // Overlapping confirmation attempt by Conversation B at 14:30-15:15 -> 409 SLOT_OCCUPIED
    const conflictBRes = await confirmChatRoute(
      new Request("http://localhost:3005/api/chat/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: cookieB,
        },
        body: JSON.stringify({
          offerId: offerB1430!.id,
          customerName: "Ana Paula",
        }),
      }),
    );
    expect(conflictBRes.status).toBe(409);
    const conflictBBody = (await conflictBRes.json()) as {
      errorCode: string;
      state: ChatStateDTO;
    };
    expect(conflictBBody.errorCode).toBe("SLOT_OCCUPIED");
    expect(conflictBBody.state.appointments).toHaveLength(0);
    expect(
      conflictBBody.state.messages[conflictBBody.state.messages.length - 1]?.trace?.efeitoReserva,
    ).toBe("rejeitou");
  });

  it("5) rejects missing, tampered, or cross-conversation visitor cookies and resets cookie cleanly", async () => {
    const resA = await postChatRoute(
      new Request("http://localhost:3005/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Quero fazer as unhas na sexta de tarde, até R$ 80",
        }),
      }),
    );
    const cookieA = extractSessionCookieHeader(resA);
    const stateA = (await resA.json()) as ChatStateDTO;
    trackConversation(stateA);
    const offerA = stateA.offers[0]!;

    const resB = await postChatRoute(
      new Request("http://localhost:3005/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Quero Manicure Tradicional na sexta de manhã",
        }),
      }),
    );
    const cookieB = extractSessionCookieHeader(resB);
    const stateB = (await resB.json()) as ChatStateDTO;
    trackConversation(stateB);

    // Missing cookie -> 401
    const noCookieRes = await confirmChatRoute(
      new Request("http://localhost:3005/api/chat/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offerId: offerA.id }),
      }),
    );
    expect(noCookieRes.status).toBe(401);

    // Tampered cookie -> 401
    const tamperedToken = `${createVisitorSessionToken({
      organizationId: SEED_IDS.salaoAmbar,
      conversationId: stateA.conversation!.id,
    })}tampered`;
    const tamperedRes = await confirmChatRoute(
      new Request("http://localhost:3005/api/chat/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `${VISITOR_SESSION_COOKIE_NAME}=${tamperedToken}`,
        },
        body: JSON.stringify({ offerId: offerA.id }),
      }),
    );
    expect(tamperedRes.status).toBe(401);

    // Conversation B trying to confirm Conversation A's offer -> 404 OFFER_NOT_FOUND
    const crossConfirmRes = await confirmChatRoute(
      new Request("http://localhost:3005/api/chat/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: cookieB,
        },
        body: JSON.stringify({ offerId: offerA.id }),
      }),
    );
    expect(crossConfirmRes.status).toBe(404);
    const crossBody = (await crossConfirmRes.json()) as { errorCode: string };
    expect(crossBody.errorCode).toBe("OFFER_NOT_FOUND");

    // Conversation B reading GET /api/chat never sees Conversation A's messages/offers
    const getBRes = await getChatRoute(
      new Request("http://localhost:3005/api/chat", {
        headers: { cookie: cookieB },
      }),
    );
    const getBState = (await getBRes.json()) as ChatStateDTO;
    expect(getBState.conversation?.id).toBe(stateB.conversation?.id);
    expect(getBState.offers.some((o) => o.id === offerA.id)).toBe(false);

    // Reset clears cookie
    const resetRes = await resetChatRoute();
    expect(resetRes.status).toBe(200);
    expect(resetRes.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(cookieA).toBeTruthy();
  });
});
