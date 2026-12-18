import "server-only";

import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import {
  clientes,
  conversas,
  db,
  mensagens,
  profissionais,
  reservas,
  servicos,
  type DbExecutor,
} from "@/infrastructure/db";
import type {
  CustomerDTO,
  CustomerDossierAppointmentDTO,
  CustomerDossierConversationDTO,
  CustomerStage,
  CustomerSummaryDTO,
} from "./schemas";

function mapCustomerRow(row: typeof clientes.$inferSelect): CustomerDTO {
  return {
    id: row.id,
    organizationId: row.estabelecimentoId,
    name: row.nome,
    phoneE164: row.telefoneE164,
    whatsappWaId: row.whatsappWaId,
    email: row.email,
    stage: row.estagio,
    origin: row.origem,
    tags: Array.isArray(row.tags) ? row.tags : [],
    notes: row.notas,
    lastMessageAt: row.ultimaMensagemEm ? row.ultimaMensagemEm.toISOString() : null,
    createdAt: row.criadoEm.toISOString(),
    updatedAt: row.atualizadoEm.toISOString(),
  };
}

export async function findCustomerByLookup(
  organizationId: string,
  params: { phoneVariants: string[]; whatsappWaId?: string },
  executor: DbExecutor = db,
): Promise<CustomerDTO | null> {
  const conditions = [];
  if (params.whatsappWaId) {
    conditions.push(eq(clientes.whatsappWaId, params.whatsappWaId));
  }
  if (params.phoneVariants.length > 0) {
    conditions.push(inArray(clientes.telefoneE164, params.phoneVariants));
  }
  if (conditions.length === 0) {
    return null;
  }

  const [row] = await executor
    .select()
    .from(clientes)
    .where(and(eq(clientes.estabelecimentoId, organizationId), or(...conditions)))
    .limit(1);

  return row ? mapCustomerRow(row) : null;
}

export async function findCustomerById(
  organizationId: string,
  customerId: string,
  executor: DbExecutor = db,
): Promise<CustomerDTO | null> {
  const [row] = await executor
    .select()
    .from(clientes)
    .where(and(eq(clientes.estabelecimentoId, organizationId), eq(clientes.id, customerId)))
    .limit(1);

  return row ? mapCustomerRow(row) : null;
}

export async function insertCustomerRecord(
  input: {
    organizationId: string;
    name: string;
    phoneE164: string | null;
    whatsappWaId: string | null;
    email: string | null;
    origin: "chat_web" | "whatsapp" | "manual";
    tags?: string[];
    notes?: string;
    lastMessageAt?: Date | null;
  },
  executor: DbExecutor = db,
): Promise<CustomerDTO> {
  const [row] = await executor
    .insert(clientes)
    .values({
      estabelecimentoId: input.organizationId,
      nome: input.name,
      telefoneE164: input.phoneE164,
      whatsappWaId: input.whatsappWaId,
      email: input.email,
      origem: input.origin,
      estagio: "novo",
      tags: input.tags ?? [],
      notas: input.notes ?? "",
      ultimaMensagemEm: input.lastMessageAt ?? null,
    })
    .returning();

  if (!row) {
    throw new Error("Failed to insert customer record.");
  }

  return mapCustomerRow(row);
}

export async function updateCustomerRecord(
  organizationId: string,
  customerId: string,
  patch: Partial<{
    nome: string;
    telefoneE164: string | null;
    whatsappWaId: string | null;
    email: string | null;
    estagio: CustomerStage;
    tags: string[];
    notas: string;
    ultimaMensagemEm: Date | null;
  }>,
  executor: DbExecutor = db,
): Promise<CustomerDTO | null> {
  const [row] = await executor
    .update(clientes)
    .set({
      ...patch,
      atualizadoEm: new Date(),
    })
    .where(and(eq(clientes.estabelecimentoId, organizationId), eq(clientes.id, customerId)))
    .returning();

  return row ? mapCustomerRow(row) : null;
}

export async function linkCustomerToConversationRecord(
  organizationId: string,
  conversationId: string,
  customerId: string,
  executor: DbExecutor = db,
): Promise<void> {
  await executor
    .update(conversas)
    .set({
      clienteId: customerId,
      atualizadaEm: new Date(),
    })
    .where(and(eq(conversas.estabelecimentoId, organizationId), eq(conversas.id, conversationId)));
}

export async function countConfirmedAppointmentsForCustomer(
  organizationId: string,
  customerId: string,
  executor: DbExecutor = db,
): Promise<number> {
  const [row] = await executor
    .select({
      count: sql<number>`count(*)::int`,
    })
    .from(reservas)
    .where(
      and(
        eq(reservas.estabelecimentoId, organizationId),
        eq(reservas.clienteId, customerId),
        eq(reservas.status, "confirmada"),
      ),
    );

  return row?.count ?? 0;
}

export async function listCustomersWithSummary(
  organizationId: string,
  filters: { search?: string; stage?: CustomerStage } = {},
  executor: DbExecutor = db,
): Promise<CustomerSummaryDTO[]> {
  const whereConditions = [eq(clientes.estabelecimentoId, organizationId)];
  if (filters.stage) {
    whereConditions.push(eq(clientes.estagio, filters.stage));
  }
  const search = filters.search?.trim();
  if (search) {
    whereConditions.push(
      or(
        ilike(clientes.nome, `%${search}%`),
        ilike(clientes.telefoneE164, `%${search}%`),
        ilike(clientes.email, `%${search}%`),
      )!,
    );
  }

  const customerRows = await executor
    .select()
    .from(clientes)
    .where(and(...whereConditions))
    .orderBy(desc(clientes.atualizadoEm));

  if (customerRows.length === 0) {
    return [];
  }

  const customerIds = customerRows.map((c) => c.id);
  const statsRows = await executor
    .select({
      clienteId: reservas.clienteId,
      totalAppointments: sql<number>`count(*)::int`,
      confirmedAppointments: sql<number>`count(*) filter (where ${reservas.status} = 'confirmada')::int`,
      totalSpentCents: sql<number>`coalesce(sum(case when ${reservas.status} = 'confirmada' then ${reservas.precoCentavosConfirmado} else 0 end), 0)::int`,
    })
    .from(reservas)
    .where(
      and(eq(reservas.estabelecimentoId, organizationId), inArray(reservas.clienteId, customerIds)),
    )
    .groupBy(reservas.clienteId);

  const statsMap = new Map(statsRows.map((s) => [s.clienteId, s]));

  return customerRows.map((row) => {
    const base = mapCustomerRow(row);
    const stats = statsMap.get(row.id);
    return {
      ...base,
      totalAppointments: stats?.totalAppointments ?? 0,
      confirmedAppointments: stats?.confirmedAppointments ?? 0,
      totalSpentCents: stats?.totalSpentCents ?? 0,
    };
  });
}

export async function listCustomerAppointmentsForDossier(
  organizationId: string,
  customerId: string,
  executor: DbExecutor = db,
): Promise<CustomerDossierAppointmentDTO[]> {
  const rows = await executor
    .select({
      id: reservas.id,
      serviceId: reservas.servicoId,
      serviceName: servicos.nome,
      professionalId: reservas.profissionalId,
      professionalName: profissionais.nome,
      inicio: reservas.inicio,
      fim: reservas.fim,
      priceCents: reservas.precoCentavosConfirmado,
      durationMinutes: reservas.duracaoMinutosConfirmada,
      status: reservas.status,
      canceladaEm: reservas.canceladaEm,
      canceladaPor: reservas.canceladaPor,
      remarcadaDeReservaId: reservas.remarcadaDeReservaId,
    })
    .from(reservas)
    .innerJoin(
      servicos,
      and(
        eq(servicos.estabelecimentoId, reservas.estabelecimentoId),
        eq(servicos.id, reservas.servicoId),
      ),
    )
    .innerJoin(
      profissionais,
      and(
        eq(profissionais.estabelecimentoId, reservas.estabelecimentoId),
        eq(profissionais.id, reservas.profissionalId),
      ),
    )
    .where(and(eq(reservas.estabelecimentoId, organizationId), eq(reservas.clienteId, customerId)))
    .orderBy(desc(reservas.inicio));

  return rows.map((row) => ({
    id: row.id,
    serviceId: row.serviceId,
    serviceName: row.serviceName,
    professionalId: row.professionalId,
    professionalName: row.professionalName,
    startIso: row.inicio.toISOString(),
    endIso: row.fim.toISOString(),
    priceCents: row.priceCents,
    durationMinutes: row.durationMinutes,
    status: row.status,
    cancelledAtIso: row.canceladaEm ? row.canceladaEm.toISOString() : null,
    cancelledBy: row.canceladaPor ?? null,
    rescheduledFromId: row.remarcadaDeReservaId ?? null,
  }));
}

export async function listCustomerConversationsForDossier(
  organizationId: string,
  customerId: string,
  executor: DbExecutor = db,
): Promise<CustomerDossierConversationDTO[]> {
  const convRows = await executor
    .select()
    .from(conversas)
    .where(
      and(eq(conversas.estabelecimentoId, organizationId), eq(conversas.clienteId, customerId)),
    )
    .orderBy(desc(conversas.atualizadaEm));

  if (convRows.length === 0) {
    return [];
  }

  const results: CustomerDossierConversationDTO[] = [];
  for (const conv of convRows) {
    const [lastMsg] = await executor
      .select({ conteudo: mensagens.conteudo })
      .from(mensagens)
      .where(
        and(eq(mensagens.estabelecimentoId, organizationId), eq(mensagens.conversaId, conv.id)),
      )
      .orderBy(desc(mensagens.criadaEm))
      .limit(1);

    results.push({
      id: conv.id,
      channel: conv.canal,
      attendanceStatus: conv.statusAtendimento,
      version: conv.versao,
      createdAtIso: conv.criadaEm.toISOString(),
      updatedAtIso: conv.atualizadaEm.toISOString(),
      lastMessagePreview: lastMsg?.conteudo ?? null,
    });
  }

  return results;
}
