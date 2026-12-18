import { expect, test } from "@playwright/test";

test("pagina inicial e healthcheck respondem corretamente", async ({ page, request }) => {
  const healthResponse = await request.get("/api/health");
  expect(healthResponse.ok()).toBe(true);
  await expect(healthResponse.json()).resolves.toMatchObject({
    ok: true,
    database: "ok",
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Salão Âmbar (Demo)" })).toBeVisible();
});
