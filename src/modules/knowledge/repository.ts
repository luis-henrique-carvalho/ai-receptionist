import "server-only";

import { and, cosineDistance, desc, eq, sql } from "drizzle-orm";
import {
  chunksConhecimento,
  db,
  documentosConhecimento,
  type DbExecutor,
} from "@/infrastructure/db";
import type { KnowledgeDocumentDTO, KnowledgeSearchHitDTO } from "./schemas";

function mapDocumentRow(
  row: typeof documentosConhecimento.$inferSelect,
  chunkCount = 0,
): KnowledgeDocumentDTO {
  return {
    id: row.id,
    organizationId: row.estabelecimentoId,
    title: row.titulo,
    category: row.categoria,
    content: row.conteudoOriginal,
    textHash: row.textHash,
    indexingStatus: row.statusIndexacao,
    indexingError: row.erroIndexacao,
    embeddingModel: row.modeloEmbedding,
    active: row.ativo,
    chunkCount,
    createdAt: row.criadoEm.toISOString(),
    updatedAt: row.atualizadoEm.toISOString(),
  };
}

export async function findKnowledgeDocumentById(
  organizationId: string,
  documentId: string,
  executor: DbExecutor = db,
): Promise<KnowledgeDocumentDTO | null> {
  const [row] = await executor
    .select()
    .from(documentosConhecimento)
    .where(
      and(
        eq(documentosConhecimento.estabelecimentoId, organizationId),
        eq(documentosConhecimento.id, documentId),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  const [countRow] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(chunksConhecimento)
    .where(
      and(
        eq(chunksConhecimento.estabelecimentoId, organizationId),
        eq(chunksConhecimento.documentoId, documentId),
      ),
    );

  return mapDocumentRow(row, countRow?.count ?? 0);
}

export async function listKnowledgeDocumentsByOrganization(
  organizationId: string,
  executor: DbExecutor = db,
): Promise<KnowledgeDocumentDTO[]> {
  const rows = await executor
    .select()
    .from(documentosConhecimento)
    .where(eq(documentosConhecimento.estabelecimentoId, organizationId))
    .orderBy(desc(documentosConhecimento.atualizadoEm));

  if (rows.length === 0) {
    return [];
  }

  const counts = await executor
    .select({
      documentoId: chunksConhecimento.documentoId,
      count: sql<number>`count(*)::int`,
    })
    .from(chunksConhecimento)
    .where(eq(chunksConhecimento.estabelecimentoId, organizationId))
    .groupBy(chunksConhecimento.documentoId);

  const countMap = new Map(counts.map((c) => [c.documentoId, c.count]));
  return rows.map((row) => mapDocumentRow(row, countMap.get(row.id) ?? 0));
}

export async function insertKnowledgeDocumentRecord(
  input: {
    organizationId: string;
    title: string;
    category: string;
    content: string;
    textHash: string;
    active: boolean;
  },
  executor: DbExecutor = db,
): Promise<KnowledgeDocumentDTO> {
  const [row] = await executor
    .insert(documentosConhecimento)
    .values({
      estabelecimentoId: input.organizationId,
      titulo: input.title,
      categoria: input.category,
      conteudoOriginal: input.content,
      textHash: input.textHash,
      statusIndexacao: "pendente",
      ativo: input.active,
    })
    .returning();

  if (!row) {
    throw new Error("Failed to insert knowledge document.");
  }

  return mapDocumentRow(row, 0);
}

export async function replaceDocumentChunksAndMarkIndexed(
  input: {
    organizationId: string;
    documentId: string;
    modelName: string;
    chunks: Array<{ order: number; content: string; embedding: number[] }>;
  },
  executor: DbExecutor = db,
): Promise<void> {
  await executor
    .delete(chunksConhecimento)
    .where(
      and(
        eq(chunksConhecimento.estabelecimentoId, input.organizationId),
        eq(chunksConhecimento.documentoId, input.documentId),
      ),
    );

  if (input.chunks.length > 0) {
    await executor.insert(chunksConhecimento).values(
      input.chunks.map((chunk) => ({
        estabelecimentoId: input.organizationId,
        documentoId: input.documentId,
        ordem: chunk.order,
        conteudo: chunk.content,
        embedding: chunk.embedding,
      })),
    );
  }

  await executor
    .update(documentosConhecimento)
    .set({
      statusIndexacao: "indexado",
      erroIndexacao: null,
      modeloEmbedding: input.modelName,
      atualizadoEm: new Date(),
    })
    .where(
      and(
        eq(documentosConhecimento.estabelecimentoId, input.organizationId),
        eq(documentosConhecimento.id, input.documentId),
      ),
    );
}

export async function markDocumentIndexingError(
  organizationId: string,
  documentId: string,
  errorMessage: string,
  executor: DbExecutor = db,
): Promise<void> {
  await executor
    .update(documentosConhecimento)
    .set({
      statusIndexacao: "erro",
      erroIndexacao: errorMessage,
      atualizadoEm: new Date(),
    })
    .where(
      and(
        eq(documentosConhecimento.estabelecimentoId, organizationId),
        eq(documentosConhecimento.id, documentId),
      ),
    );
}

export async function updateKnowledgeDocumentMetadata(
  organizationId: string,
  documentId: string,
  patch: Partial<{
    titulo: string;
    categoria: string;
    conteudoOriginal: string;
    textHash: string;
    ativo: boolean;
  }>,
  executor: DbExecutor = db,
): Promise<KnowledgeDocumentDTO | null> {
  const [row] = await executor
    .update(documentosConhecimento)
    .set({
      ...patch,
      atualizadoEm: new Date(),
    })
    .where(
      and(
        eq(documentosConhecimento.estabelecimentoId, organizationId),
        eq(documentosConhecimento.id, documentId),
      ),
    )
    .returning();

  return row ? mapDocumentRow(row) : null;
}

export async function deleteKnowledgeDocumentRecord(
  organizationId: string,
  documentId: string,
  executor: DbExecutor = db,
): Promise<boolean> {
  const deleted = await executor
    .delete(documentosConhecimento)
    .where(
      and(
        eq(documentosConhecimento.estabelecimentoId, organizationId),
        eq(documentosConhecimento.id, documentId),
      ),
    )
    .returning({ id: documentosConhecimento.id });

  return deleted.length > 0;
}

export async function searchKnowledgeChunksByVector(
  organizationId: string,
  queryEmbedding: number[],
  options: { limit: number; minSimilarity: number },
  executor: DbExecutor = db,
): Promise<KnowledgeSearchHitDTO[]> {
  const similarity = sql<number>`1 - (${cosineDistance(chunksConhecimento.embedding, queryEmbedding)})`;

  const rows = await executor
    .select({
      documentId: documentosConhecimento.id,
      title: documentosConhecimento.titulo,
      category: documentosConhecimento.categoria,
      chunkOrder: chunksConhecimento.ordem,
      content: chunksConhecimento.conteudo,
      similarity,
    })
    .from(chunksConhecimento)
    .innerJoin(
      documentosConhecimento,
      and(
        eq(documentosConhecimento.estabelecimentoId, chunksConhecimento.estabelecimentoId),
        eq(documentosConhecimento.id, chunksConhecimento.documentoId),
      ),
    )
    .where(
      and(
        eq(chunksConhecimento.estabelecimentoId, organizationId),
        eq(documentosConhecimento.ativo, true),
        eq(documentosConhecimento.statusIndexacao, "indexado"),
      ),
    )
    .orderBy(desc(similarity))
    .limit(options.limit);

  return rows
    .filter((row) => Number(row.similarity) >= options.minSimilarity)
    .map((row) => ({
      ...row,
      similarity: Number(Number(row.similarity).toFixed(4)),
    }));
}
