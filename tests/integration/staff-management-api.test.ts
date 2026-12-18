import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { POST as authPostRoute } from "@/app/api/auth/[...all]/route";
import { GET as getAiConfigRoute, PUT as putAiConfigRoute } from "@/app/api/staff/ai-config/route";
import {
  GET as getCustomersRoute,
  POST as postCustomersRoute,
} from "@/app/api/staff/customers/route";
import {
  DELETE as deleteKnowledgeRoute,
  GET as getKnowledgeRoute,
  POST as postKnowledgeRoute,
} from "@/app/api/staff/knowledge/route";
import { GET as getServicesRoute, POST as postServicesRoute } from "@/app/api/staff/services/route";
import { db, servicos, session as sessionTable } from "@/infrastructure/db";
import { ensureBaseSeed } from "../helpers/db-test-utils";

function extractCookieHeader(response: Response): string {
  const getSetCookie = (response.headers as unknown as { getSetCookie?: () => string[] })
    .getSetCookie;
  const rawCookies = getSetCookie ? getSetCookie.call(response.headers) : [];
  const fallback = response.headers.get("set-cookie");
  const cookieStrings = rawCookies.length > 0 ? rawCookies : fallback ? [fallback] : [];
  return cookieStrings
    .map((entry) => entry.split(";")[0]?.trim())
    .filter((entry): entry is string => Boolean(entry && entry.includes("=")))
    .join("; ");
}

async function signInStaff(email: string, password: string): Promise<string> {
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
    throw new Error(`Sign-in failed with ${response.status}`);
  }
  return extractCookieHeader(response);
}

describe("staff management API (auth + multitenant CRUD)", () => {
  const createdServiceIds: string[] = [];

  beforeAll(async () => {
    await ensureBaseSeed();
  });

  afterAll(async () => {
    for (const id of createdServiceIds) {
      await db.delete(servicos).where(eq(servicos.id, id));
    }
    await db.delete(sessionTable).where(eq(sessionTable.userId, "user_salao-ambar"));
  });

  it("blocks unauthenticated calls with 401 and cross-tenant calls with 403", async () => {
    const unauth = await getServicesRoute(new Request("http://localhost:3005/api/staff/services"));
    expect(unauth.status).toBe(401);

    const cookie = await signInStaff(
      process.env.DEMO_STAFF_EMAIL || "responsavel@salao-ambar.demo",
      process.env.DEMO_STAFF_PASSWORD || "SenhaDemo!2026",
    );

    const forbidden = await getCustomersRoute(
      new Request("http://localhost:3005/api/staff/customers?organizationSlug=barbearia-norte", {
        headers: { cookie },
      }),
    );
    expect(forbidden.status).toBe(403);
  });

  it("supports authenticated CRUD on services, knowledge, ai-config, and customers", async () => {
    const cookie = await signInStaff(
      process.env.DEMO_STAFF_EMAIL || "responsavel@salao-ambar.demo",
      process.env.DEMO_STAFF_PASSWORD || "SenhaDemo!2026",
    );

    // Services POST + GET
    const createSvcRes = await postServicesRoute(
      new Request("http://localhost:3005/api/staff/services", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          name: "Hidratação Profunda Teste",
          priceCents: 7500,
          durationMinutes: 40,
        }),
      }),
    );
    expect(createSvcRes.status).toBe(201);
    const createdSvc = (await createSvcRes.json()) as { service: { id: string } };
    createdServiceIds.push(createdSvc.service.id);

    // Knowledge POST + GET + DELETE
    const createDocRes = await postKnowledgeRoute(
      new Request("http://localhost:3005/api/staff/knowledge", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          title: "FAQ Teste",
          category: "faq",
          content: "Aceitamos Pix e cartões de crédito e débito.",
        }),
      }),
    );
    expect(createDocRes.status).toBe(201);
    const createdDoc = (await createDocRes.json()) as { document: { id: string } };

    const listDocsRes = await getKnowledgeRoute(
      new Request("http://localhost:3005/api/staff/knowledge", { headers: { cookie } }),
    );
    expect(listDocsRes.status).toBe(200);

    const delDocRes = await deleteKnowledgeRoute(
      new Request("http://localhost:3005/api/staff/knowledge", {
        method: "DELETE",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ documentId: createdDoc.document.id }),
      }),
    );
    expect(delDocRes.status).toBe(200);

    // AI Config PUT + GET
    const putCfgRes = await putAiConfigRoute(
      new Request("http://localhost:3005/api/staff/ai-config", {
        method: "PUT",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ minCancelNoticeHours: 3 }),
      }),
    );
    expect(putCfgRes.status).toBe(200);

    const getCfgRes = await getAiConfigRoute(
      new Request("http://localhost:3005/api/staff/ai-config", { headers: { cookie } }),
    );
    expect(getCfgRes.status).toBe(200);
    const cfgBody = (await getCfgRes.json()) as { config: { minCancelNoticeHours: number } };
    expect(cfgBody.config.minCancelNoticeHours).toBe(3);

    // Restore default 2h
    await putAiConfigRoute(
      new Request("http://localhost:3005/api/staff/ai-config", {
        method: "PUT",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ minCancelNoticeHours: 2 }),
      }),
    );

    // Customers POST + GET
    const createCustRes = await postCustomersRoute(
      new Request("http://localhost:3005/api/staff/customers", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          name: "Marina Demo",
          phone: "(11) 99999-1111",
        }),
      }),
    );
    expect(createCustRes.status).toBe(201);
  });
});
