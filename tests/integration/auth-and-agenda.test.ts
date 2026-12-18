import "dotenv/config";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { GET as getAgendaRoute } from "@/app/api/agenda/route";
import { POST as authPostRoute } from "@/app/api/auth/[...all]/route";
import { db, session as sessionTable } from "@/infrastructure/db";
import { createConversation } from "@/modules/conversations/service";
import type { AgendaResponseDTO } from "@/modules/scheduling/schemas";
import { confirmOffer, findAndCreateOffers } from "@/modules/scheduling/service";
import {
  cleanupTestConversations,
  ensureBaseSeed,
  SEED_IDS,
  SEED_SLUGS,
} from "../helpers/db-test-utils";

const REFERENCE_NOW = new Date("2030-05-15T09:00:00-03:00"); // Wednesday; Friday is 2030-05-17
const FRIDAY_LOCAL_DATE = "2030-05-17";

function extractCookieHeader(response: Response): string {
  const getSetCookie = (response.headers as unknown as { getSetCookie?: () => string[] })
    .getSetCookie;
  const rawCookies = getSetCookie ? getSetCookie.call(response.headers) : [];
  const fallback = response.headers.get("set-cookie");
  const cookieStrings = rawCookies.length > 0 ? rawCookies : fallback ? [fallback] : [];

  const pairs = cookieStrings
    .map((entry) => entry.split(";")[0]?.trim())
    .filter((entry): entry is string => Boolean(entry && entry.includes("=")));

  if (pairs.length === 0) {
    throw new Error("Expected Set-Cookie header on auth response");
  }

  return pairs.join("; ");
}

async function signInAsStaff(email: string, password: string): Promise<string> {
  const response = await authPostRoute(
    new Request("http://localhost:3005/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3005",
      },
      body: JSON.stringify({ email, password }),
    }),
  );

  if (response.status !== 200) {
    throw new Error(`Expected 200 on signIn for ${email}, got ${response.status}`);
  }

  return extractCookieHeader(response);
}

describe("staff authentication & multitenant agenda isolation (PostgreSQL + Better Auth)", () => {
  const createdConversationIds: string[] = [];
  const createdUserEmailsForSessionCleanup: string[] = [];

  beforeAll(async () => {
    await ensureBaseSeed();
  });

  afterEach(async () => {
    await cleanupTestConversations(createdConversationIds.splice(0));
  });

  afterAll(async () => {
    await cleanupTestConversations(createdConversationIds.splice(0));
    if (createdUserEmailsForSessionCleanup.length > 0) {
      const userIds = createdUserEmailsForSessionCleanup.map((slug) => `user_${slug}`);
      await db.delete(sessionTable).where(inArray(sessionTable.userId, userIds));
    }
  });

  it("1) rejects unauthenticated requests to GET /api/agenda with 401", async () => {
    const response = await getAgendaRoute(new Request("http://localhost:3005/api/agenda"));
    expect(response.status).toBe(401);

    const body = (await response.json()) as { errorCode: string };
    expect(body.errorCode).toBe("STAFF_UNAUTHORIZED");
  });

  it("2) allows salao-ambar staff to list only salao-ambar appointments, and revokes access after signOut", async () => {
    // Create a confirmed appointment in Salão Âmbar
    const ambarConv = await createConversation({ organizationId: SEED_IDS.salaoAmbar });
    createdConversationIds.push(ambarConv.id);
    const ambarOffers = await findAndCreateOffers(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: ambarConv.id,
        serviceId: SEED_IDS.manicureEmGel,
        professionalId: SEED_IDS.camilaSouza,
        date: FRIDAY_LOCAL_DATE,
        period: "afternoon",
      },
      { now: REFERENCE_NOW },
    );
    expect(ambarOffers.length).toBeGreaterThan(0);
    const ambarConfirmed = await confirmOffer(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: ambarConv.id,
        offerId: ambarOffers[0]!.id,
        customerName: "Cliente Âmbar Integração",
      },
      { now: REFERENCE_NOW },
    );

    // Create a confirmed appointment in Barbearia Norte (must stay isolated)
    const norteConv = await createConversation({ organizationId: SEED_IDS.barbeariaNorte });
    createdConversationIds.push(norteConv.id);
    const norteOffers = await findAndCreateOffers(
      {
        organizationId: SEED_IDS.barbeariaNorte,
        conversationId: norteConv.id,
        serviceId: SEED_IDS.corteMasculino,
        professionalId: SEED_IDS.lucasFerreira,
        date: FRIDAY_LOCAL_DATE,
        period: "afternoon",
      },
      { now: REFERENCE_NOW },
    );
    expect(norteOffers.length).toBeGreaterThan(0);
    const norteConfirmed = await confirmOffer(
      {
        organizationId: SEED_IDS.barbeariaNorte,
        conversationId: norteConv.id,
        offerId: norteOffers[0]!.id,
        customerName: "Cliente Norte Integração",
      },
      { now: REFERENCE_NOW },
    );

    createdUserEmailsForSessionCleanup.push(SEED_SLUGS.salaoAmbar);
    const cookieHeader = await signInAsStaff(
      process.env.DEMO_STAFF_EMAIL || "responsavel@salao-ambar.demo",
      process.env.DEMO_STAFF_PASSWORD || "SenhaDemo!2026",
    );

    const agendaRes = await getAgendaRoute(
      new Request("http://localhost:3005/api/agenda", {
        headers: { cookie: cookieHeader },
      }),
    );
    expect(agendaRes.status).toBe(200);
    const agenda = (await agendaRes.json()) as AgendaResponseDTO;

    expect(agenda.organization.id).toBe(SEED_IDS.salaoAmbar);
    expect(agenda.organization.slug).toBe(SEED_SLUGS.salaoAmbar);
    expect(agenda.user.email).toBe(process.env.DEMO_STAFF_EMAIL || "responsavel@salao-ambar.demo");
    expect(agenda.appointments.some((a) => a.id === ambarConfirmed.appointment.id)).toBe(true);
    expect(agenda.appointments.some((a) => a.id === norteConfirmed.appointment.id)).toBe(false);
    expect(agenda.appointments.every((a) => a.organizationId === SEED_IDS.salaoAmbar)).toBe(true);

    // Filter by professionalId works cleanly
    const filteredRes = await getAgendaRoute(
      new Request(
        `http://localhost:3005/api/agenda?professionalId=${encodeURIComponent(SEED_IDS.beatrizLima)}`,
        {
          headers: { cookie: cookieHeader },
        },
      ),
    );
    expect(filteredRes.status).toBe(200);
    const filteredAgenda = (await filteredRes.json()) as AgendaResponseDTO;
    expect(filteredAgenda.appointments.some((a) => a.id === ambarConfirmed.appointment.id)).toBe(
      false,
    );

    // Sign out revokes the session token immediately
    const signOutRes = await authPostRoute(
      new Request("http://localhost:3005/api/auth/sign-out", {
        method: "POST",
        headers: {
          cookie: cookieHeader,
          origin: "http://localhost:3005",
        },
      }),
    );
    expect(signOutRes.status).toBe(200);

    const afterSignOutRes = await getAgendaRoute(
      new Request("http://localhost:3005/api/agenda", {
        headers: { cookie: cookieHeader },
      }),
    );
    expect(afterSignOutRes.status).toBe(401);
  });

  it("3) enforces multitenant isolation: barbearia-norte staff gets 403 for salao-ambar and 200 only for barbearia-norte", async () => {
    const ambarConv = await createConversation({ organizationId: SEED_IDS.salaoAmbar });
    createdConversationIds.push(ambarConv.id);
    const ambarOffers = await findAndCreateOffers(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: ambarConv.id,
        serviceId: SEED_IDS.manicureTradicional,
        professionalId: SEED_IDS.camilaSouza,
        date: FRIDAY_LOCAL_DATE,
        period: "morning",
      },
      { now: REFERENCE_NOW },
    );
    const ambarConfirmed = await confirmOffer(
      {
        organizationId: SEED_IDS.salaoAmbar,
        conversationId: ambarConv.id,
        offerId: ambarOffers[0]!.id,
        customerName: "Cliente Âmbar Privada",
      },
      { now: REFERENCE_NOW },
    );

    const norteConv = await createConversation({ organizationId: SEED_IDS.barbeariaNorte });
    createdConversationIds.push(norteConv.id);
    const norteOffers = await findAndCreateOffers(
      {
        organizationId: SEED_IDS.barbeariaNorte,
        conversationId: norteConv.id,
        serviceId: SEED_IDS.corteMasculino,
        professionalId: SEED_IDS.lucasFerreira,
        date: FRIDAY_LOCAL_DATE,
        period: "morning",
      },
      { now: REFERENCE_NOW },
    );
    const norteConfirmed = await confirmOffer(
      {
        organizationId: SEED_IDS.barbeariaNorte,
        conversationId: norteConv.id,
        offerId: norteOffers[0]!.id,
        customerName: "Cliente Norte Privada",
      },
      { now: REFERENCE_NOW },
    );

    createdUserEmailsForSessionCleanup.push(SEED_SLUGS.barbeariaNorte);
    const norteCookie = await signInAsStaff(
      process.env.DEMO_ISOLATION_EMAIL || "gestor@barbearia-norte.demo",
      process.env.DEMO_ISOLATION_PASSWORD || "SenhaIsolamento!2026",
    );

    // Cross-tenant attempt -> 403 Forbidden
    const forbiddenRes = await getAgendaRoute(
      new Request(`http://localhost:3005/api/agenda?organizationSlug=${SEED_SLUGS.salaoAmbar}`, {
        headers: { cookie: norteCookie },
      }),
    );
    expect(forbiddenRes.status).toBe(403);
    const forbiddenBody = (await forbiddenRes.json()) as { errorCode: string };
    expect(forbiddenBody.errorCode).toBe("STAFF_FORBIDDEN");

    // Own organization -> 200 OK with strictly scoped appointments
    const ownRes = await getAgendaRoute(
      new Request(
        `http://localhost:3005/api/agenda?organizationSlug=${SEED_SLUGS.barbeariaNorte}`,
        {
          headers: { cookie: norteCookie },
        },
      ),
    );
    expect(ownRes.status).toBe(200);
    const ownAgenda = (await ownRes.json()) as AgendaResponseDTO;

    expect(ownAgenda.organization.id).toBe(SEED_IDS.barbeariaNorte);
    expect(ownAgenda.appointments.some((a) => a.id === norteConfirmed.appointment.id)).toBe(true);
    expect(ownAgenda.appointments.some((a) => a.id === ambarConfirmed.appointment.id)).toBe(false);
    expect(ownAgenda.appointments.every((a) => a.organizationId === SEED_IDS.barbeariaNorte)).toBe(
      true,
    );

    // Clean up session created for this user
    await db
      .delete(sessionTable)
      .where(eq(sessionTable.userId, `user_${SEED_SLUGS.barbeariaNorte}`));
  });
});
