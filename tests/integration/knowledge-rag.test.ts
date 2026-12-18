import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { db, documentosConhecimento } from "@/infrastructure/db";
import {
  createAndIndexKnowledgeDocument,
  deleteKnowledgeDocument,
  searchKnowledgeBase,
  updateKnowledgeDocument,
} from "@/modules/knowledge/service";
import { ensureBaseSeed, SEED_IDS } from "../helpers/db-test-utils";

describe("knowledge RAG integration (pgvector + tenant isolation)", () => {
  const createdDocIds: string[] = [];

  beforeAll(async () => {
    await ensureBaseSeed();
  });

  afterAll(async () => {
    if (createdDocIds.length > 0) {
      await db
        .delete(documentosConhecimento)
        .where(inArray(documentosConhecimento.id, createdDocIds));
    }
  });

  it("indexes document, skips re-embedding when textHash is unchanged, and isolates tenants", async () => {
    const doc = await createAndIndexKnowledgeDocument({
      organizationId: SEED_IDS.salaoAmbar,
      title: "Protocolo Especial Esmaltação Blindada",
      category: "cuidados",
      content: "Não molhar as unhas em água quente nas primeiras 3 horas após esmaltação blindada.",
      active: true,
    });
    createdDocIds.push(doc.id);

    expect(doc.indexingStatus).toBe("indexado");
    expect(doc.chunkCount).toBeGreaterThanOrEqual(1);

    // Update metadata with identical text -> hash matches, stays indexed
    const unchanged = await updateKnowledgeDocument({
      organizationId: SEED_IDS.salaoAmbar,
      documentId: doc.id,
      title: doc.title,
      category: doc.category,
      content: doc.content,
    });
    expect(unchanged.textHash).toBe(doc.textHash);
    expect(unchanged.indexingStatus).toBe("indexado");

    // Search in Salão Âmbar finds the document
    const ambarHits = await searchKnowledgeBase({
      organizationId: SEED_IDS.salaoAmbar,
      query: "esmaltação blindada água quente",
      limit: 5,
    });
    expect(ambarHits.some((h) => h.documentId === doc.id)).toBe(true);

    // Search in Barbearia Norte NEVER leaks Salão Âmbar's document
    const norteHits = await searchKnowledgeBase({
      organizationId: SEED_IDS.barbeariaNorte,
      query: "esmaltação blindada água quente",
      limit: 5,
    });
    expect(norteHits.some((h) => h.documentId === doc.id)).toBe(false);

    await deleteKnowledgeDocument(SEED_IDS.salaoAmbar, doc.id);
    const idx = createdDocIds.indexOf(doc.id);
    if (idx >= 0) createdDocIds.splice(idx, 1);
  });
});
