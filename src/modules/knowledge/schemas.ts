import { z } from "zod";

export const KnowledgeDocumentCategorySchema = z.enum([
  "geral",
  "politicas",
  "cuidados",
  "faq",
  "horario_local",
]);
export type KnowledgeDocumentCategory = z.infer<typeof KnowledgeDocumentCategorySchema>;

export const KnowledgeIndexingStatusSchema = z.enum(["pendente", "indexado", "erro"]);
export type KnowledgeIndexingStatus = z.infer<typeof KnowledgeIndexingStatusSchema>;

export const KnowledgeDocumentDTOSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  title: z.string(),
  category: z.string(),
  content: z.string(),
  textHash: z.string(),
  indexingStatus: KnowledgeIndexingStatusSchema,
  indexingError: z.string().nullable(),
  embeddingModel: z.string().nullable(),
  active: z.boolean(),
  chunkCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type KnowledgeDocumentDTO = z.infer<typeof KnowledgeDocumentDTOSchema>;

export const KnowledgeSearchHitSchema = z.object({
  documentId: z.string().uuid(),
  title: z.string(),
  category: z.string(),
  chunkOrder: z.number().int().nonnegative(),
  content: z.string(),
  similarity: z.number(),
});
export type KnowledgeSearchHitDTO = z.infer<typeof KnowledgeSearchHitSchema>;

export const CreateKnowledgeDocumentInputSchema = z.object({
  organizationId: z.string().uuid(),
  title: z.string().trim().min(2, "Informe o título do documento.").max(160),
  category: z.string().trim().min(1).max(60).default("geral"),
  content: z.string().trim().min(10, "Informe o conteúdo do documento.").max(20000),
  active: z.boolean().optional().default(true),
});
export type CreateKnowledgeDocumentInput = z.input<typeof CreateKnowledgeDocumentInputSchema>;

export const UpdateKnowledgeDocumentInputSchema = z.object({
  organizationId: z.string().uuid(),
  documentId: z.string().uuid(),
  title: z.string().trim().min(2).max(160).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  content: z.string().trim().min(10).max(20000).optional(),
  active: z.boolean().optional(),
});
export type UpdateKnowledgeDocumentInput = z.infer<typeof UpdateKnowledgeDocumentInputSchema>;

export const SearchKnowledgeInputSchema = z.object({
  organizationId: z.string().uuid(),
  query: z.string().trim().min(2).max(500),
  limit: z.number().int().min(1).max(10).optional().default(4),
  minSimilarity: z.number().min(-1).max(1).optional().default(0),
});
export type SearchKnowledgeInput = z.input<typeof SearchKnowledgeInputSchema>;
