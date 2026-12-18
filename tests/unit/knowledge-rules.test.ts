import { describe, expect, it } from "vitest";
import {
  chunkDocumentText,
  computeDocumentTextHash,
  EMBEDDING_DIMENSIONS,
  generateMockEmbedding,
} from "@/modules/knowledge/rules";

describe("knowledge rules", () => {
  it("computes deterministic text hash ignoring surrounding whitespace", () => {
    const h1 = computeDocumentTextHash("Política", "politicas", "Texto de teste.");
    const h2 = computeDocumentTextHash("  Política  ", "POLITICAS", "Texto de teste.  ");
    const h3 = computeDocumentTextHash("Política", "politicas", "Texto alterado.");

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).toHaveLength(64);
  });

  it("splits long text into bounded overlapping chunks", () => {
    const longParagraph = "Palavra ".repeat(150).trim();
    const chunks = chunkDocumentText(longParagraph, { maxChars: 300, overlapChars: 50 });

    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(300);
      expect(chunk.length).toBeGreaterThan(0);
    }
  });

  it("generates L2-normalized deterministic 768-D mock embeddings", () => {
    const v1 = generateMockEmbedding("cancelamento com 2 horas de antecedência");
    const v2 = generateMockEmbedding("cancelamento com 2 horas de antecedência");
    const v3 = generateMockEmbedding("estacionamento conveniado na rua lateral");

    expect(v1).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(v1).toEqual(v2);
    expect(v1).not.toEqual(v3);

    const norm = Math.sqrt(v1.reduce((acc, val) => acc + val * val, 0));
    expect(norm).toBeCloseTo(1, 3);
  });
});
