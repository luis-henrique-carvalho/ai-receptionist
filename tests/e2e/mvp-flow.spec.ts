import "dotenv/config";
import { eq, inArray } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { conversas, db, getPgClient, reservas } from "../../src/db";

async function cleanupAppointmentsByCustomerName(customerName: string): Promise<void> {
  const matchingAppointments = await db
    .select({
      id: reservas.id,
      conversationId: reservas.conversaId,
    })
    .from(reservas)
    .where(eq(reservas.clienteNome, customerName));

  const conversationIds = Array.from(
    new Set(matchingAppointments.map((row) => row.conversationId)),
  );

  await db.delete(reservas).where(eq(reservas.clienteNome, customerName));

  if (conversationIds.length > 0) {
    await db.delete(conversas).where(inArray(conversas.id, conversationIds));
  }
}

test.describe("MVP visitor-to-staff end-to-end flow", () => {
  const uniqueCustomerName = `Cliente E2E ${Date.now()}`;

  test.afterAll(async () => {
    await cleanupAppointmentsByCustomerName(uniqueCustomerName);
    await getPgClient().end();
  });

  test("visitor books in chat, unauthenticated /agenda redirects to /login, staff sees booking and logout revokes access", async ({
    page,
    request,
  }) => {
    // 1) Visitor opens local chat and submits booking request
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Salão Âmbar (Demo)" })).toBeVisible();

    const messageInput = page.getByLabel("Mensagem para o atendimento");
    await messageInput.fill("Quero fazer as unhas na sexta de tarde, até R$ 80");
    await page.getByRole("button", { name: "Enviar" }).click();

    const confirmButtons = page.getByRole("button", { name: "Confirmar horário" });
    await expect(confirmButtons.first()).toBeVisible({ timeout: 15_000 });

    // 2) Fill unique customer name and confirm the first active offer explicitly
    await page.getByLabel("Nome para a reserva").fill(uniqueCustomerName);
    await confirmButtons.first().click();

    await expect(page.getByText(/Reserva confirmada!/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(`Cliente: ${uniqueCustomerName}`)).toBeVisible();

    // 3) Accessing /agenda without staff session redirects to /login
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Entrar na agenda" })).toBeVisible();

    // Unauthenticated API request returns 401
    const unauthApiResponse = await request.get("/api/agenda");
    expect(unauthApiResponse.status()).toBe(401);

    // 4) Staff signs in with demo credentials and sees the newly created appointment
    await page.getByLabel("E-mail").fill("responsavel@salao-ambar.demo");
    await page.getByLabel("Senha").fill("SenhaDemo!2026");
    await page.getByRole("button", { name: "Entrar" }).click();

    await expect(page).toHaveURL(/\/agenda$/);
    await expect(page.getByRole("heading", { name: "Salão Âmbar (Demo)" })).toBeVisible();
    await expect(page.getByText(uniqueCustomerName)).toBeVisible();

    // 5) Staff signs out and loses access to /agenda and /api/agenda
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/login$/);

    const postLogoutApiResponse = await page.request.get("/api/agenda");
    expect(postLogoutApiResponse.status()).toBe(401);
  });
});
