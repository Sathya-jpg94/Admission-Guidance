const STOPWORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'in', 'a', 'an', 'and', 'or', 'for', 'to', 'of',
  'with', 'by', 'from', 'as', 'are', 'was', 'were', 'be', 'been', 'it', 'this', 'that',
  'what', 'can', 'i', 'my', 'me', 'you', 'your', 'we', 'our', 'about', 'how', 'do', 'does',
]);

export function tokenizeText(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return [];
  return normalized
    .split(' ')
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic 192-dimensional normalized dense semantic hash embedding
 * using unigrams, character trigrams (for typo/morphology tolerance), and bigrams.
 * Keeps FAISS-style dense vector search synchronized with SQLite with zero cold-start latency.
 */
export function computeLocalEmbedding(text: string, dims = 192): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = tokenizeText(text);
  if (tokens.length === 0) return vec;

  const addFeature = (feat: string, weight: number) => {
    const h = hashString(feat);
    const idx = h % dims;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    addFeature(`w:${tok}`, 1.4);
    // Character 3-grams for typo tolerance & Telugu/Hindi/English morphological overlap
    if (tok.length >= 4) {
      for (let j = 0; j <= tok.length - 3; j += 1) {
        addFeature(`c:${tok.slice(j, j + 3)}`, 0.35);
      }
    }
    if (i + 1 < tokens.length) {
      addFeature(`b:${tok}_${tokens[i + 1]}`, 0.8);
    }
  }

  let normSq = 0;
  for (let i = 0; i < dims; i += 1) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < dims; i += 1) vec[i] = Number((vec[i] / norm).toFixed(5));
  return vec;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}
