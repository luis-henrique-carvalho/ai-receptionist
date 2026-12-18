import { createHash } from "node:crypto";

export const EMBEDDING_DIMENSIONS = 768;

function normalizeTextForNgrams(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function addWeightedToken(vector: Float64Array, token: string, weight: number): void {
  const digest = createHash("sha256").update(token, "utf8").digest();
  const bucket = digest.readUInt32BE(0) % EMBEDDING_DIMENSIONS;
  const sign = (digest[4]! & 1) === 0 ? 1 : -1;
  vector[bucket]! += sign * weight;
}

/**
 * Deterministic L2-normalized 768-D local embedding using SHA-256 hashed
 * word tokens and character n-grams (1..3) for zero-cost mock mode and CI.
 */
export function generateMockEmbedding(text: string): number[] {
  const vec = new Float64Array(EMBEDDING_DIMENSIONS);
  const normalized = normalizeTextForNgrams(text);
  if (!normalized) {
    vec[0] = 1;
    return Array.from(vec);
  }

  const words = normalized.split(" ").filter(Boolean);
  for (const word of words) {
    addWeightedToken(vec, `w:${word}`, 2.5);
    for (let i = 0; i < word.length; i++) {
      addWeightedToken(vec, `1:${word[i]}`, 0.4);
      if (i + 2 <= word.length) {
        addWeightedToken(vec, `2:${word.slice(i, i + 2)}`, 0.9);
      }
      if (i + 3 <= word.length) {
        addWeightedToken(vec, `3:${word.slice(i, i + 3)}`, 1.4);
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    normSq += vec[i]! * vec[i]!;
  }
  const norm = Math.sqrt(normSq) || 1;
  const result = new Array<number>(EMBEDDING_DIMENSIONS);
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    result[i] = Number((vec[i]! / norm).toFixed(6));
  }
  return result;
}

export type ChunkOptions = {
  maxChars?: number;
  overlapChars?: number;
};

/**
 * Computes a deterministic SHA-256 hash over normalized title, category, and content
 * to avoid unnecessary re-embedding when a document is saved without text changes.
 */
export function computeDocumentTextHash(title: string, category: string, content: string): string {
  const normalized = [
    title.trim().replace(/\s+/g, " "),
    category.trim().toLowerCase(),
    content.trim().replace(/\r\n/g, "\n"),
  ].join("\n---\n");

  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

/**
 * Splits a knowledge document into overlapping, bounded text chunks suitable for
 * vector indexing without breaking words unnecessarily.
 */
export function chunkDocumentText(text: string, options: ChunkOptions = {}): string[] {
  const maxChars = Math.max(120, options.maxChars ?? 600);
  const overlapChars = Math.min(Math.floor(maxChars / 2), Math.max(0, options.overlapChars ?? 80));

  const cleaned = text.replace(/\r\n/g, "\n").trim();
  if (!cleaned) {
    return [];
  }

  if (cleaned.length <= maxChars) {
    return [cleaned];
  }

  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const pushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) {
      chunks.push(trimmed);
    }
  };

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      if (current) {
        pushCurrent();
        current = "";
      }
      let start = 0;
      while (start < para.length) {
        let end = Math.min(start + maxChars, para.length);
        if (end < para.length) {
          const lastSpace = para.lastIndexOf(" ", end);
          if (lastSpace > start + Math.floor(maxChars * 0.5)) {
            end = lastSpace;
          }
        }
        const slice = para.slice(start, end).trim();
        if (slice) {
          chunks.push(slice);
        }
        if (end >= para.length) {
          break;
        }
        start = Math.max(start + 1, end - overlapChars);
      }
      continue;
    }

    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      pushCurrent();
      const tail =
        overlapChars > 0 && current.length > overlapChars
          ? current.slice(-overlapChars).trim()
          : "";
      current = tail ? `${tail}\n\n${para}` : para;
      if (current.length > maxChars) {
        current = para;
      }
    }
  }

  if (current) {
    pushCurrent();
  }

  return chunks;
}
