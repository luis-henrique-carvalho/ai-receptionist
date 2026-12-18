import "server-only";

import { db, type DbExecutor } from "@/infrastructure/db";
import {
  countConfirmedAppointmentsForCustomer,
  findCustomerById,
  findCustomerByLookup,
  insertCustomerRecord,
  linkCustomerToConversationRecord,
  listCustomerAppointmentsForDossier,
  listCustomerConversationsForDossier,
  listCustomersWithSummary,
  updateCustomerRecord,
} from "./repository";
import {
  buildPhoneLookupVariants,
  computeNextCustomerStage,
  normalizeBrazilianPhone,
} from "./rules";
import {
  CreateManualCustomerInputSchema,
  ResolveOrUpsertCustomerInputSchema,
  UpdateCustomerCrmInputSchema,
  type CreateManualCustomerInput,
  type CustomerDTO,
  type CustomerDossier360DTO,
  type CustomerStage,
  type CustomerSummaryDTO,
  type ResolveOrUpsertCustomerInput,
  type UpdateCustomerCrmInput,
} from "./schemas";

export class CustomerNotFoundError extends Error {
  readonly code = "CUSTOMER_NOT_FOUND" as const;
  readonly status = 404 as const;

  constructor(message = "Cliente não encontrado neste estabelecimento.") {
    super(message);
    this.name = "CustomerNotFoundError";
  }
}

export class InvalidCustomerPhoneError extends Error {
  readonly code = "INVALID_CUSTOMER_PHONE" as const;
  readonly status = 400 as const;

  constructor(message = "Telefone brasileiro inválido. Informe DDD + número.") {
    super(message);
    this.name = "InvalidCustomerPhoneError";
  }
}

/**
 * Resolves an existing customer by Brazilian phone variants (with/without 9th digit & DDI)
 * or WhatsApp WA ID within the organization, or creates a new customer record.
 */
export async function resolveOrUpsertCustomer(
  rawInput: ResolveOrUpsertCustomerInput,
  executor: DbExecutor = db,
): Promise<CustomerDTO> {
  const input = ResolveOrUpsertCustomerInputSchema.parse(rawInput);

  const normalizedPhone = input.phone ? normalizeBrazilianPhone(input.phone) : null;
  if (input.phone && !normalizedPhone) {
    throw new InvalidCustomerPhoneError();
  }

  const phoneVariants = input.phone ? buildPhoneLookupVariants(input.phone) : [];
  const existing = await findCustomerByLookup(
    input.organizationId,
    {
      phoneVariants,
      whatsappWaId: input.whatsappWaId,
    },
    executor,
  );

  const now = new Date();
  if (existing) {
    const patch: Parameters<typeof updateCustomerRecord>[2] = {};
    if (input.name && (existing.name === "Cliente" || existing.name === "Cliente do chat")) {
      patch.nome = input.name;
    }
    if (input.whatsappWaId && !existing.whatsappWaId) {
      patch.whatsappWaId = input.whatsappWaId;
    }
    if (normalizedPhone && !existing.phoneE164) {
      patch.telefoneE164 = normalizedPhone;
    }
    if (input.email && !existing.email) {
      patch.email = input.email;
    }
    if (input.touchLastMessage) {
      patch.ultimaMensagemEm = now;
    }

    if (Object.keys(patch).length > 0) {
      const updated = await updateCustomerRecord(
        input.organizationId,
        existing.id,
        patch,
        executor,
      );
      if (updated) {
        return updated;
      }
    }
    return existing;
  }

  return insertCustomerRecord(
    {
      organizationId: input.organizationId,
      name: input.name ?? "Cliente",
      phoneE164: normalizedPhone,
      whatsappWaId: input.whatsappWaId ?? null,
      email: input.email ?? null,
      origin: input.origin,
      lastMessageAt: input.touchLastMessage ? now : null,
    },
    executor,
  );
}

export async function createManualCustomer(
  rawInput: CreateManualCustomerInput,
): Promise<CustomerDTO> {
  const input = CreateManualCustomerInputSchema.parse(rawInput);
  const normalizedPhone = normalizeBrazilianPhone(input.phone);
  if (!normalizedPhone) {
    throw new InvalidCustomerPhoneError();
  }

  return resolveOrUpsertCustomer({
    organizationId: input.organizationId,
    name: input.name,
    phone: normalizedPhone,
    email: input.email,
    origin: "manual",
    touchLastMessage: false,
  }).then(async (customer) => {
    if (input.tags.length > 0 || input.notes) {
      const updated = await updateCustomerRecord(input.organizationId, customer.id, {
        tags: input.tags,
        notas: input.notes,
      });
      if (updated) {
        return updated;
      }
    }
    return customer;
  });
}

export async function linkCustomerToConversation(
  organizationId: string,
  conversationId: string,
  customerId: string,
  executor: DbExecutor = db,
): Promise<void> {
  await linkCustomerToConversationRecord(organizationId, conversationId, customerId, executor);
}

export async function syncCustomerStageFromAppointments(
  organizationId: string,
  customerId: string,
  executor: DbExecutor = db,
): Promise<CustomerDTO | null> {
  const customer = await findCustomerById(organizationId, customerId, executor);
  if (!customer) {
    return null;
  }

  const confirmedCount = await countConfirmedAppointmentsForCustomer(
    organizationId,
    customerId,
    executor,
  );
  const nextStage = computeNextCustomerStage(customer.stage, confirmedCount);
  if (nextStage === customer.stage) {
    return customer;
  }

  return updateCustomerRecord(organizationId, customerId, { estagio: nextStage }, executor);
}

export async function listOrganizationCustomers(
  organizationId: string,
  filters: { search?: string; stage?: CustomerStage } = {},
): Promise<CustomerSummaryDTO[]> {
  return listCustomersWithSummary(organizationId, filters);
}

export async function getCustomerDossier360(
  organizationId: string,
  customerId: string,
): Promise<CustomerDossier360DTO> {
  const summaries = await listCustomersWithSummary(organizationId);
  const summary = summaries.find((c) => c.id === customerId);
  if (!summary) {
    throw new CustomerNotFoundError();
  }

  const [appointments, conversations] = await Promise.all([
    listCustomerAppointmentsForDossier(organizationId, customerId),
    listCustomerConversationsForDossier(organizationId, customerId),
  ]);

  return {
    customer: summary,
    appointments,
    conversations,
  };
}

export async function updateCustomerCrmFields(
  rawInput: UpdateCustomerCrmInput,
): Promise<CustomerDTO> {
  const input = UpdateCustomerCrmInputSchema.parse(rawInput);
  const existing = await findCustomerById(input.organizationId, input.customerId);
  if (!existing) {
    throw new CustomerNotFoundError();
  }

  const patch: Parameters<typeof updateCustomerRecord>[2] = {};
  if (input.name !== undefined) {
    patch.nome = input.name;
  }
  if (input.phone !== undefined) {
    if (input.phone === null || input.phone === "") {
      patch.telefoneE164 = null;
    } else {
      const normalized = normalizeBrazilianPhone(input.phone);
      if (!normalized) {
        throw new InvalidCustomerPhoneError();
      }
      patch.telefoneE164 = normalized;
    }
  }
  if (input.email !== undefined) {
    patch.email = input.email;
  }
  if (input.stage !== undefined) {
    patch.estagio = input.stage;
  }
  if (input.tags !== undefined) {
    patch.tags = input.tags;
  }
  if (input.notes !== undefined) {
    patch.notas = input.notes;
  }

  const updated = await updateCustomerRecord(input.organizationId, input.customerId, patch);
  if (!updated) {
    throw new CustomerNotFoundError();
  }
  return updated;
}
