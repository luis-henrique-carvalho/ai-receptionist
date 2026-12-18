import "server-only";

import { db } from "@/infrastructure/db";
import { embedTexts } from "./embeddings";
import {
  deleteKnowledgeDocumentRecord,
  findKnowledgeDocumentById,
  insertKnowledgeDocumentRecord,
  listKnowledgeDocumentsByOrganization,
  markDocumentIndexingError,
  replaceDocumentChunksAndMarkIndexed,
  searchKnowledgeChunksByVector,
  updateKnowledgeDocumentMetadata,
} from "./repository";
import { chunkDocumentText, computeDocumentTextHash } from "./rules";
import {
  CreateKnowledgeDocumentInputSchema,
  SearchKnowledgeInputSchema,
  UpdateKnowledgeDocumentInputSchema,
  type CreateKnowledgeDocumentInput,
  type KnowledgeDocumentDTO,
  type KnowledgeSearchHitDTO,
  type SearchKnowledgeInput,
  type UpdateKnowledgeDocumentInput,
} from "./schemas";

export class KnowledgeDocumentNotFoundError extends Error {
  readonly code = "KNOWLEDGE_DOCUMENT_NOT_FOUND" as const;
  readonly status = 404 as const;

  constructor(message = "Documento de conhecimento não encontrado.") {
    super(message);
    this.name = "KnowledgeDocumentNotFoundError";
  }
}

async function indexDocumentContent(
  organizationId: string,
  documentId: string,
  title: string,
  content: string,
): Promise<void> {
  const rawChunks = chunkDocumentText(`${title}\n\n${content}`);
  try {
    const { embeddings, modelName } = await embedTexts(rawChunks);
    const payload = rawChunks.map((chunkContent, index) => ({
      order: index,
      content: chunkContent,
      embedding: embeddings[index]!,
    }));

    await db.transaction(async (tx) => {
      await replaceDocumentChunksAndMarkIndexed(
        {
          organizationId,
          documentId,
          modelName,
          chunks: payload,
        },
        tx,
      );
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao indexar documento.";
    await markDocumentIndexingError(organizationId, documentId, message);
    throw err;
  }
}

export async function createAndIndexKnowledgeDocument(
  rawInput: CreateKnowledgeDocumentInput,
): Promise<KnowledgeDocumentDTO> {
  const input = CreateKnowledgeDocumentInputSchema.parse(rawInput);
  const textHash = computeDocumentTextHash(input.title, input.category, input.content);

  const created = await insertKnowledgeDocumentRecord({
    organizationId: input.organizationId,
    title: input.title,
    category: input.category,
    content: input.content,
    textHash,
    active: input.active,
  });

  await indexDocumentContent(input.organizationId, created.id, input.title, input.content);
  const refreshed = await findKnowledgeDocumentById(input.organizationId, created.id);
  return refreshed ?? created;
}

export async function updateKnowledgeDocument(
  rawInput: UpdateKnowledgeDocumentInput,
): Promise<KnowledgeDocumentDTO> {
  const input = UpdateKnowledgeDocumentInputSchema.parse(rawInput);
  const existing = await findKnowledgeDocumentById(input.organizationId, input.documentId);
  if (!existing) {
    throw new KnowledgeDocumentNotFoundError();
  }

  const nextTitle = input.title ?? existing.title;
  const nextCategory = input.category ?? existing.category;
  const nextContent = input.content ?? existing.content;
  const nextActive = input.active ?? existing.active;
  const nextHash = computeDocumentTextHash(nextTitle, nextCategory, nextContent);

  await updateKnowledgeDocumentMetadata(input.organizationId, input.documentId, {
    titulo: nextTitle,
    categoria: nextCategory,
    conteudoOriginal: nextContent,
    textHash: nextHash,
    ativo: nextActive,
  });

  const needsReindex = nextHash !== existing.textHash || existing.indexingStatus !== "indexado";

  if (needsReindex) {
    await indexDocumentContent(input.organizationId, input.documentId, nextTitle, nextContent);
  }

  const refreshed = await findKnowledgeDocumentById(input.organizationId, input.documentId);
  if (!refreshed) {
    throw new KnowledgeDocumentNotFoundError();
  }
  return refreshed;
}

export async function deleteKnowledgeDocument(
  organizationId: string,
  documentId: string,
): Promise<void> {
  const deleted = await deleteKnowledgeDocumentRecord(organizationId, documentId);
  if (!deleted) {
    throw new KnowledgeDocumentNotFoundError();
  }
}

export async function reindexOrganizationKnowledge(
  organizationId: string,
): Promise<{ reindexedCount: number }> {
  const docs = await listKnowledgeDocumentsByOrganization(organizationId);
  let reindexedCount = 0;

  for (const doc of docs) {
    if (!doc.active) {
      continue;
    }
    await indexDocumentContent(organizationId, doc.id, doc.title, doc.content);
    reindexedCount += 1;
  }

  return { reindexedCount };
}

export async function listKnowledgeDocuments(
  organizationId: string,
): Promise<KnowledgeDocumentDTO[]> {
  return listKnowledgeDocumentsByOrganization(organizationId);
}

export async function searchKnowledgeBase(
  rawInput: SearchKnowledgeInput,
): Promise<KnowledgeSearchHitDTO[]> {
  const input = SearchKnowledgeInputSchema.parse(rawInput);
  const { embeddings } = await embedTexts([input.query]);
  const queryEmbedding = embeddings[0];
  if (!queryEmbedding) {
    return [];
  }

  return searchKnowledgeChunksByVector(input.organizationId, queryEmbedding, {
    limit: input.limit,
    minSimilarity: input.minSimilarity,
  });
}
