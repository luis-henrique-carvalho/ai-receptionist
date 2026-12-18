import "dotenv/config";
import { eq, inArray } from "drizzle-orm";
import { runSeed } from "@/db/seed";
import { conversas, db, estabelecimentos, reservas, servicos } from "@/infrastructure/db";

export const SEED_SLUGS = {
  salaoAmbar: "salao-ambar",
  barbeariaNorte: "barbearia-norte",
} as const;

export const SEED_IDS = {
  salaoAmbar: "11111111-1111-4111-8111-111111111111",
  barbeariaNorte: "11111111-1111-4111-8111-111111111122",
  manicureTradicional: "22222222-2222-4222-8222-222222222201",
  manicureEmGel: "22222222-2222-4222-8222-222222222202",
  spaDosPes: "22222222-2222-4222-8222-222222222203",
  corteMasculino: "22222222-2222-4222-8222-222222222211",
  camilaSouza: "33333333-3333-4333-8333-333333333301",
  beatrizLima: "33333333-3333-4333-8333-333333333302",
  lucasFerreira: "33333333-3333-4333-8333-333333333311",
} as const;

/**
 * Ensures that the demo seed records are present in PostgreSQL.
 */
export async function ensureBaseSeed(): Promise<void> {
  const existing = await db
    .select({ id: estabelecimentos.id })
    .from(estabelecimentos)
    .where(inArray(estabelecimentos.slug, [SEED_SLUGS.salaoAmbar, SEED_SLUGS.barbeariaNorte]));

  if (existing.length < 2) {
    await runSeed();
  }
}

/**
 * Deletes only conversations created during tests along with their appointments, offers, and messages,
 * leaving the base seed data untouched.
 */
export async function cleanupTestConversations(conversationIds: readonly string[]): Promise<void> {
  const ids = Array.from(new Set(conversationIds)).filter(Boolean);
  if (ids.length === 0) {
    return;
  }

  // Appointments do not cascade on conversation deletion, so delete them first.
  await db.delete(reservas).where(inArray(reservas.conversaId, ids));
  await db.delete(conversas).where(inArray(conversas.id, ids));
}

/**
 * Runs an async callback with a service temporarily updated and always restores original values afterward.
 */
export async function withTemporarilyUpdatedService<T>(
  organizationId: string,
  serviceId: string,
  changes: { priceCents?: number; durationMinutes?: number },
  fn: () => Promise<T>,
): Promise<T> {
  const [original] = await db.select().from(servicos).where(eq(servicos.id, serviceId)).limit(1);

  if (!original || original.estabelecimentoId !== organizationId) {
    throw new Error(`Service not found for temporary update: ${serviceId}`);
  }

  await db
    .update(servicos)
    .set({
      precoCentavos: changes.priceCents ?? original.precoCentavos,
      duracaoMinutos: changes.durationMinutes ?? original.duracaoMinutos,
      atualizadoEm: new Date(),
    })
    .where(eq(servicos.id, serviceId));

  try {
    return await fn();
  } finally {
    await db
      .update(servicos)
      .set({
        precoCentavos: original.precoCentavos,
        duracaoMinutos: original.duracaoMinutos,
        atualizadoEm: original.atualizadoEm,
      })
      .where(eq(servicos.id, serviceId));
  }
}
