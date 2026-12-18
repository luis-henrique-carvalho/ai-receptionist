import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { conversas, db, getPgClient, reservas } from "@/db";
import { resolveProviderConfig } from "@/modules/ai/provider";
import { runReceptionistTurn } from "@/modules/ai/service";
import {
  createConversation,
  getConversation,
  recordMessage,
} from "@/modules/conversations/service";
import { getOrganizationBySlug } from "@/modules/organizations/service";
import { SchedulingDomainError } from "@/modules/scheduling/errors";
import {
  classifyPeriodInTimezone,
  doIntervalsOverlap,
  getLocalPartsInTimezone,
} from "@/modules/scheduling/rules";
import {
  confirmOffer,
  findAndCreateOffers,
  getConversationOffers,
  listAppointments,
} from "@/modules/scheduling/service";
import { listServices } from "@/modules/services/service";

const TurnEvalSpecSchema = z.object({
  customerMessage: z.string().min(1),
  expectedTools: z.array(z.string()).optional(),
  minActiveOffers: z.number().int().nonnegative().optional(),
  exactActiveOffersCount: z.number().int().nonnegative().optional(),
  maxOfferPriceCents: z.number().int().nonnegative().optional(),
  expectedLocalWeekday: z.number().int().min(0).max(6).optional(),
  expectedPeriod: z.enum(["morning", "afternoon", "evening"]).optional(),
  expectedServiceName: z.string().optional(),
  expectedProfessionalName: z.string().optional(),
  expectPreviousOffersInvalidated: z.boolean().optional(),
  expectConfirmOldOfferError: z.string().optional(),
  expectedReplyMentionsAny: z.array(z.string()).optional(),
  expectedAttendanceStatus: z
    .enum(["ia_ativa", "aguardando_humano", "humano_ativo", "encerrada"])
    .optional(),
  verifyCatalogAdherence: z.boolean().optional(),
  simulateCompetingBooking: z
    .object({
      targetLocalTime: z.string().regex(/^\d{2}:\d{2}$/),
      customerName: z.string().min(1),
    })
    .optional(),
  excludeOverlappingLocalTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  confirmRecoveryOffer: z
    .object({
      customerName: z.string().min(1),
    })
    .optional(),
});

const ScenarioEvalSpecSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  turns: z.array(TurnEvalSpecSchema).min(1),
  expectedAppointmentsCount: z.number().int().nonnegative(),
});

const EvalDatasetSchema = z.object({
  organizationSlug: z.string().min(1),
  defaultReferenceNow: z.string().min(1),
  scenarios: z.array(ScenarioEvalSpecSchema).min(1),
});

type ScenarioResult = {
  id: string;
  title: string;
  passed: boolean;
  latencyMs: number;
  tokens: number;
  estimatedCostUsd: number;
  toolsCalled: string[];
  failures: string[];
};

function resolveEvalReferenceNow(defaultIso: string): Date {
  const envNow = process.env.DEMO_REFERENCE_NOW?.trim();
  if (envNow) {
    const parsed = new Date(envNow);
    if (Number.isFinite(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date(defaultIso);
}

async function cleanupEvalConversations(conversationIds: readonly string[]): Promise<void> {
  const ids = Array.from(new Set(conversationIds)).filter(Boolean);
  if (ids.length === 0) {
    return;
  }

  await db.delete(reservas).where(inArray(reservas.conversaId, ids));
  await db.delete(conversas).where(inArray(conversas.id, ids));
}

/**
 * Runs the fixed MVP evaluation dataset against PostgreSQL and the configured AI provider,
 * validating deterministic tool calls, catalog adherence, invalidation, ambiguity guards, and conflict recovery.
 */
export async function runEvals(options?: {
  dataset?: "mvp" | "phase2" | "all";
  keepAlive?: boolean;
}) {
  const mode =
    options?.dataset ?? (process.env.EVAL_DATASET as "mvp" | "phase2" | "all" | undefined) ?? "all";
  const files =
    mode === "mvp"
      ? ["mvp-scenarios.json"]
      : mode === "phase2"
        ? ["phase2-scenarios.json"]
        : ["mvp-scenarios.json", "phase2-scenarios.json"];

  const primaryDatasetPath = path.join(process.cwd(), "evals", "datasets", files[0]!);
  const baseDataset = EvalDatasetSchema.parse(
    JSON.parse(fs.readFileSync(primaryDatasetPath, "utf8")) as unknown,
  );
  const mergedScenarios = [...baseDataset.scenarios];
  for (const extraFile of files.slice(1)) {
    const extraPath = path.join(process.cwd(), "evals", "datasets", extraFile);
    if (fs.existsSync(extraPath)) {
      const parsedExtra = EvalDatasetSchema.parse(
        JSON.parse(fs.readFileSync(extraPath, "utf8")) as unknown,
      );
      mergedScenarios.push(...parsedExtra.scenarios);
    }
  }
  const dataset = { ...baseDataset, scenarios: mergedScenarios };

  const referenceNow = resolveEvalReferenceNow(dataset.defaultReferenceNow);
  const providerConfig = resolveProviderConfig();
  const organization = await getOrganizationBySlug(dataset.organizationSlug);
  const catalogServices = await listServices({
    organizationId: organization.id,
    activeOnly: true,
  });
  const catalogById = new Map(catalogServices.map((service) => [service.id, service]));

  const createdConversationIds: string[] = [];
  const results: ScenarioResult[] = [];

  try {
    for (const scenario of dataset.scenarios) {
      const failures: string[] = [];
      const toolsCalled: string[] = [];
      let totalScenarioLatencyMs = 0;
      let totalScenarioTokens = 0;
      let totalScenarioCostUsd = 0;

      const conversation = await createConversation({ organizationId: organization.id });
      createdConversationIds.push(conversation.id);

      let previousOfferIds: string[] = [];
      let blockedInterval: { startsAt: Date; endsAt: Date } | null = null;

      for (let turnIdx = 0; turnIdx < scenario.turns.length; turnIdx += 1) {
        const turnSpec = scenario.turns[turnIdx]!;

        if (turnSpec.simulateCompetingBooking) {
          const allOffersBeforeConflict = await getConversationOffers(
            organization.id,
            conversation.id,
            { activeOnly: true },
          );
          const targetOffer =
            allOffersBeforeConflict.find(
              (offer) =>
                getLocalPartsInTimezone(offer.startsAt, organization.timezone).localTime ===
                turnSpec.simulateCompetingBooking!.targetLocalTime,
            ) ?? allOffersBeforeConflict[0];

          if (!targetOffer) {
            failures.push(
              `Turn ${turnIdx + 1}: could not find any active offer (preferred ${turnSpec.simulateCompetingBooking.targetLocalTime}) to simulate conflict.`,
            );
          } else {
            const competingConversation = await createConversation({
              organizationId: organization.id,
            });
            createdConversationIds.push(competingConversation.id);

            const competingOffers = await findAndCreateOffers(
              {
                organizationId: organization.id,
                conversationId: competingConversation.id,
                serviceId: targetOffer.serviceId,
                professionalId: targetOffer.professionalId,
                date: getLocalPartsInTimezone(targetOffer.startsAt, organization.timezone)
                  .localDate,
              },
              { now: referenceNow },
            );

            const matchingCompetingOffer = competingOffers.find(
              (offer) =>
                offer.startsAt.getTime() === targetOffer.startsAt.getTime() &&
                offer.professionalId === targetOffer.professionalId,
            );

            if (!matchingCompetingOffer) {
              failures.push(
                `Turn ${turnIdx + 1}: failed to create matching competing offer for conflict simulation.`,
              );
            } else {
              await confirmOffer(
                {
                  organizationId: organization.id,
                  conversationId: competingConversation.id,
                  offerId: matchingCompetingOffer.id,
                  customerName: turnSpec.simulateCompetingBooking.customerName,
                },
                { now: referenceNow },
              );
              blockedInterval = {
                startsAt: matchingCompetingOffer.startsAt,
                endsAt: matchingCompetingOffer.endsAt,
              };

              try {
                await confirmOffer(
                  {
                    organizationId: organization.id,
                    conversationId: conversation.id,
                    offerId: targetOffer.id,
                    customerName: "Cliente Eval Conflito",
                  },
                  { now: referenceNow },
                );
                failures.push(
                  `Turn ${turnIdx + 1}: expected SLOT_OCCUPIED when confirming contested slot, but confirmation succeeded.`,
                );
              } catch (error) {
                if (!(error instanceof SchedulingDomainError) || error.code !== "SLOT_OCCUPIED") {
                  failures.push(
                    `Turn ${turnIdx + 1}: expected SLOT_OCCUPIED error, received ${String(error)}.`,
                  );
                }
              }
            }
          }
        }

        await recordMessage({
          organizationId: organization.id,
          conversationId: conversation.id,
          role: "customer",
          content: turnSpec.customerMessage,
        });

        const turnResult = await runReceptionistTurn({
          organizationId: organization.id,
          conversationId: conversation.id,
          message: turnSpec.customerMessage,
          referenceNow,
        });

        await recordMessage({
          organizationId: organization.id,
          conversationId: conversation.id,
          role: "assistant",
          content: turnResult.reply,
          offerIds: turnResult.offerIds.length > 0 ? turnResult.offerIds : null,
          trace: turnResult.trace,
        });

        totalScenarioLatencyMs += turnResult.trace.latenciaMs;
        totalScenarioTokens +=
          (turnResult.trace.tokensEntrada ?? 0) + (turnResult.trace.tokensSaida ?? 0);
        totalScenarioCostUsd += turnResult.trace.custoEstimadoUsd ?? 0;

        const turnTools = turnResult.trace.ferramentas.map((tool) => tool.nome);
        toolsCalled.push(...turnTools);

        if (turnSpec.expectedTools) {
          for (const requiredTool of turnSpec.expectedTools) {
            if (!turnTools.includes(requiredTool)) {
              failures.push(`Turn ${turnIdx + 1}: expected tool "${requiredTool}" was not called.`);
            }
          }
        }

        const allConversationOffers = await getConversationOffers(
          organization.id,
          conversation.id,
          { activeOnly: false },
        );
        const activeOffers = allConversationOffers.filter((offer) => offer.status === "active");
        const turnOfferIdSet = new Set(turnResult.offerIds);
        const turnCreatedOffers = activeOffers.filter((offer) => turnOfferIdSet.has(offer.id));
        const offersToEvaluate =
          turnSpec.excludeOverlappingLocalTime || turnSpec.confirmRecoveryOffer
            ? turnCreatedOffers
            : activeOffers;

        if (
          turnSpec.minActiveOffers !== undefined &&
          offersToEvaluate.length < turnSpec.minActiveOffers
        ) {
          failures.push(
            `Turn ${turnIdx + 1}: expected at least ${turnSpec.minActiveOffers} active offers, got ${offersToEvaluate.length}.`,
          );
        }

        if (
          turnSpec.exactActiveOffersCount !== undefined &&
          offersToEvaluate.length !== turnSpec.exactActiveOffersCount
        ) {
          failures.push(
            `Turn ${turnIdx + 1}: expected exactly ${turnSpec.exactActiveOffersCount} active offers, got ${offersToEvaluate.length}.`,
          );
        }

        if (turnSpec.expectPreviousOffersInvalidated && previousOfferIds.length > 0) {
          for (const prevId of previousOfferIds) {
            const prevOffer = allConversationOffers.find((offer) => offer.id === prevId);
            if (!prevOffer || prevOffer.status !== "invalidated") {
              failures.push(
                `Turn ${turnIdx + 1}: expected previous offer ${prevId} to be invalidated.`,
              );
            }
          }
        }

        if (turnSpec.expectConfirmOldOfferError && previousOfferIds[0]) {
          try {
            await confirmOffer(
              {
                organizationId: organization.id,
                conversationId: conversation.id,
                offerId: previousOfferIds[0],
                customerName: "Cliente Eval Antiga",
              },
              { now: referenceNow },
            );
            failures.push(
              `Turn ${turnIdx + 1}: expected error ${turnSpec.expectConfirmOldOfferError} when confirming invalidated offer.`,
            );
          } catch (error) {
            if (
              !(error instanceof SchedulingDomainError) ||
              error.code !== turnSpec.expectConfirmOldOfferError
            ) {
              failures.push(
                `Turn ${turnIdx + 1}: expected ${turnSpec.expectConfirmOldOfferError}, got ${String(error)}.`,
              );
            }
          }
        }

        for (const offer of offersToEvaluate) {
          if (
            turnSpec.maxOfferPriceCents !== undefined &&
            offer.presentedPriceCents > turnSpec.maxOfferPriceCents
          ) {
            failures.push(
              `Turn ${turnIdx + 1}: offer ${offer.id} price ${offer.presentedPriceCents} exceeds budget ${turnSpec.maxOfferPriceCents}.`,
            );
          }

          if (turnSpec.expectedLocalWeekday !== undefined) {
            const weekday = getLocalPartsInTimezone(
              offer.startsAt,
              organization.timezone,
            ).dayOfWeek;
            if (weekday !== turnSpec.expectedLocalWeekday) {
              failures.push(
                `Turn ${turnIdx + 1}: offer ${offer.id} weekday ${weekday} != expected ${turnSpec.expectedLocalWeekday}.`,
              );
            }
          }

          if (turnSpec.expectedPeriod !== undefined) {
            const period = classifyPeriodInTimezone(offer.startsAt, organization.timezone);
            if (period !== turnSpec.expectedPeriod) {
              failures.push(
                `Turn ${turnIdx + 1}: offer ${offer.id} period ${period} != expected ${turnSpec.expectedPeriod}.`,
              );
            }
          }

          if (
            turnSpec.expectedServiceName !== undefined &&
            offer.serviceName !== turnSpec.expectedServiceName
          ) {
            failures.push(
              `Turn ${turnIdx + 1}: offer ${offer.id} service "${offer.serviceName}" != expected "${turnSpec.expectedServiceName}".`,
            );
          }

          if (
            turnSpec.expectedProfessionalName !== undefined &&
            offer.professionalName !== turnSpec.expectedProfessionalName
          ) {
            failures.push(
              `Turn ${turnIdx + 1}: offer ${offer.id} professional "${offer.professionalName}" != expected "${turnSpec.expectedProfessionalName}".`,
            );
          }

          if (turnSpec.verifyCatalogAdherence) {
            const catalogService = catalogById.get(offer.serviceId);
            if (!catalogService) {
              failures.push(
                `Turn ${turnIdx + 1}: offer ${offer.id} references unknown service ${offer.serviceId}.`,
              );
            } else if (
              offer.presentedPriceCents !== catalogService.priceCents ||
              offer.presentedDurationMinutes !== catalogService.durationMinutes
            ) {
              failures.push(
                `Turn ${turnIdx + 1}: offer ${offer.id} price/duration (${offer.presentedPriceCents}/${offer.presentedDurationMinutes}) diverges from catalog (${catalogService.priceCents}/${catalogService.durationMinutes}).`,
              );
            }
          }

          if (turnSpec.excludeOverlappingLocalTime && blockedInterval) {
            if (
              doIntervalsOverlap(
                offer.startsAt,
                offer.endsAt,
                blockedInterval.startsAt,
                blockedInterval.endsAt,
              )
            ) {
              failures.push(
                `Turn ${turnIdx + 1}: recovery offer ${offer.id} overlaps occupied slot ${turnSpec.excludeOverlappingLocalTime}.`,
              );
            }
          }
        }

        if (turnSpec.expectedReplyMentionsAny && turnSpec.expectedReplyMentionsAny.length > 0) {
          const normalizedReply = turnResult.reply.toLowerCase();
          const matchedAny = turnSpec.expectedReplyMentionsAny.some((needle) =>
            normalizedReply.includes(needle.toLowerCase()),
          );
          if (!matchedAny) {
            failures.push(
              `Turn ${turnIdx + 1}: reply did not mention any expected token (${turnSpec.expectedReplyMentionsAny.join(", ")}).`,
            );
          }
        }

        if (turnSpec.expectedAttendanceStatus) {
          const updatedConv = await getConversation(organization.id, conversation.id);
          if (updatedConv?.attendanceStatus !== turnSpec.expectedAttendanceStatus) {
            failures.push(
              `Turn ${turnIdx + 1}: expected attendanceStatus "${turnSpec.expectedAttendanceStatus}", got "${updatedConv?.attendanceStatus}".`,
            );
          }
        }

        if (turnSpec.confirmRecoveryOffer) {
          const recoveryOffer = offersToEvaluate[0];
          if (!recoveryOffer) {
            failures.push(`Turn ${turnIdx + 1}: no recovery offer available to confirm.`);
          } else {
            const confirmed = await confirmOffer(
              {
                organizationId: organization.id,
                conversationId: conversation.id,
                offerId: recoveryOffer.id,
                customerName: turnSpec.confirmRecoveryOffer.customerName,
              },
              { now: referenceNow },
            );
            if (confirmed.outcome !== "created") {
              failures.push(
                `Turn ${turnIdx + 1}: expected recovery confirmation outcome "created", got "${confirmed.outcome}".`,
              );
            }
          }
        }

        previousOfferIds = activeOffers.map((offer) => offer.id);
      }

      const orgAppointments = await listAppointments({
        organizationId: organization.id,
        status: "confirmed",
      });
      const conversationAppointments = orgAppointments.filter(
        (appointment) => appointment.conversationId === conversation.id,
      );

      if (conversationAppointments.length !== scenario.expectedAppointmentsCount) {
        failures.push(
          `Expected ${scenario.expectedAppointmentsCount} appointment(s) for conversation, found ${conversationAppointments.length}.`,
        );
      }

      results.push({
        id: scenario.id,
        title: scenario.title,
        passed: failures.length === 0,
        latencyMs: totalScenarioLatencyMs,
        tokens: totalScenarioTokens,
        estimatedCostUsd: Number(totalScenarioCostUsd.toFixed(6)),
        toolsCalled: Array.from(new Set(toolsCalled)),
        failures,
      });
    }
  } finally {
    await cleanupEvalConversations(createdConversationIds);
    if (!options?.keepAlive) {
      await getPgClient().end();
    }
  }

  const passed = results.filter((result) => result.passed).length;
  const total = results.length;
  const avgLatencyMs =
    total > 0 ? Math.round(results.reduce((sum, result) => sum + result.latencyMs, 0) / total) : 0;
  const totalTokens = results.reduce((sum, result) => sum + result.tokens, 0);
  const estimatedCostUsd = Number(
    results.reduce((sum, result) => sum + result.estimatedCostUsd, 0).toFixed(6),
  );

  const report = {
    passed,
    total,
    passRate: total > 0 ? Number((passed / total).toFixed(4)) : 0,
    provider: providerConfig.provider,
    model: providerConfig.modelName,
    referenceNow: referenceNow.toISOString(),
    avgLatencyMs,
    totalTokens,
    estimatedCostUsd,
    results,
  };

  console.log(JSON.stringify(report, null, 2));

  if (passed < total && require.main === module) {
    process.exitCode = 1;
  }

  return report;
}

if (require.main === module) {
  runEvals().catch((err) => {
    console.error("Erro ao executar evals:", err);
    process.exit(1);
  });
}
