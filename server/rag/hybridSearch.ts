import crypto from 'node:crypto';
import { db } from '../db/database.ts';
import { detectPromptInjection } from '../security/auth.ts';
import { computeLocalEmbedding, cosineSimilarity, tokenizeText } from './embeddings.ts';

export interface RetrievedEvidence {
  chunkId: number;
  sourceId: number;
  title: string;
  heading: string;
  content: string;
  officialUrl: string;
  academicYear: string;
  publishedDate: string;
  retrievedAt: string;
  verificationStatus: string;
  pageNumber: number;
  bm25Score: number;
  vectorScore: number;
  rrfScore: number;
}

interface RawChunkRow {
  chunk_id: number;
  source_id: number;
  heading: string;
  content: string;
  tokens_json: string;
  embedding_json: string;
  page_number: number;
  title: string;
  official_url: string;
  academic_year: string;
  published_date: string;
  retrieved_at: string;
  verification_status: string;
  source_type: string;
}

export interface ChunkInput {
  heading: string;
  content: string;
  pageNumber: number;
}

/**
 * Heading-aware document chunker preserving section titles and approximate page numbers.
 */
export function chunkDocumentText(rawText: string, maxChunkChars = 900): ChunkInput[] {
  const cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .trim();
  if (!cleaned) return [];

  const lines = cleaned.split('\n');
  const sections: Array<{ heading: string; lines: string[]; page: number }> = [];
  let currentHeading = 'General Information';
  let currentLines: string[] = [];
  let page = 1;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^---\s*page\s+(\d+)/i.test(trimmed)) {
      const m = trimmed.match(/(\d+)/);
      if (m) page = Number(m[1]);
      continue;
    }
    const isMarkdownHeading = /^#{1,4}\s+(.+)$/.exec(trimmed);
    const isAllCapsHeading =
      trimmed.length >= 4 &&
      trimmed.length <= 80 &&
      /^[A-Z0-9\s&/:-]+$/.test(trimmed) &&
      /[A-Z]/.test(trimmed);

    if (isMarkdownHeading || isAllCapsHeading) {
      if (currentLines.length > 0) {
        sections.push({ heading: currentHeading, lines: currentLines, page });
        currentLines = [];
      }
      currentHeading = isMarkdownHeading ? isMarkdownHeading[1].trim() : trimmed;
    } else if (trimmed.length > 0) {
      currentLines.push(trimmed);
    }
  }
  if (currentLines.length > 0) {
    sections.push({ heading: currentHeading, lines: currentLines, page });
  }

  const chunks: ChunkInput[] = [];
  for (const sec of sections) {
    const joined = sec.lines.join(' ');
    if (joined.length <= maxChunkChars) {
      chunks.push({ heading: sec.heading, content: joined, pageNumber: sec.page });
    } else {
      const sentences = joined.split(/(?<=[.!?])\s+/);
      let buf = '';
      for (const s of sentences) {
        if ((buf + ' ' + s).trim().length > maxChunkChars && buf.length > 0) {
          chunks.push({ heading: sec.heading, content: buf.trim(), pageNumber: sec.page });
          buf = s;
        } else {
          buf = (buf + ' ' + s).trim();
        }
      }
      if (buf.length > 0) {
        chunks.push({ heading: sec.heading, content: buf.trim(), pageNumber: sec.page });
      }
    }
  }

  return chunks;
}

export function ingestKnowledgeDocument(params: {
  title: string;
  content: string;
  sourceType?: string;
  officialUrl?: string;
  academicYear?: string;
  publishedDate?: string;
  verificationStatus?: 'verified_current' | 'verified_historical' | 'stale' | 'awaiting_review';
}): { duplicate: boolean; sourceId?: number; chunkCount: number; warning?: string } {
  const injectionCheck = detectPromptInjection(params.content);
  const sanitizedContent = injectionCheck.flagged
    ? params.content.replace(/ignore\s+(all\s+)?(previous|prior|above)\s+instructions/gi, '[redacted-directive]')
    : params.content;

  const contentHash = crypto
    .createHash('sha256')
    .update(`${params.title.trim()}::${sanitizedContent.trim()}`)
    .digest('hex');

  const existing = db
    .prepare('SELECT id, chunk_count FROM knowledge_sources WHERE content_hash = ?')
    .get(contentHash) as { id: number; chunk_count: number } | undefined;

  if (existing) {
    return { duplicate: true, sourceId: existing.id, chunkCount: existing.chunk_count };
  }

  const chunks = chunkDocumentText(sanitizedContent);
  if (chunks.length === 0) {
    throw new Error('Document contains no extractable text content.');
  }

  let sourceId = 0;
  const tx = db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO knowledge_sources
          (title, source_type, official_url, academic_year, published_date, verification_status, content_hash, chunk_count, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'indexed')`
      )
      .run(
        params.title.trim(),
        params.sourceType || 'uploaded_document',
        params.officialUrl || '',
        params.academicYear || '2025-26',
        params.publishedDate || new Date().toISOString().slice(0, 10),
        params.verificationStatus || 'awaiting_review',
        contentHash,
        chunks.length
      );
    sourceId = Number(res.lastInsertRowid);

    const insertChunk = db.prepare(
      `INSERT INTO indexed_chunks
        (source_id, chunk_index, heading, content, metadata_json, tokens_json, embedding_json, page_number)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    chunks.forEach((ch, idx) => {
      const indexText = `${params.title} — ${ch.heading}: ${ch.content}`;
      const tokens = tokenizeText(indexText);
      const embedding = computeLocalEmbedding(indexText);
      insertChunk.run(
        sourceId,
        idx,
        ch.heading,
        ch.content,
        JSON.stringify({
          source_title: params.title,
          academic_year: params.academicYear || '2025-26',
          official_url: params.officialUrl || '',
        }),
        JSON.stringify(tokens),
        JSON.stringify(embedding),
        ch.pageNumber
      );
    });
  });

  tx();
  return {
    duplicate: false,
    sourceId,
    chunkCount: chunks.length,
    warning: injectionCheck.flagged ? injectionCheck.reason : undefined,
  };
}

export function reindexAllChunks(): { sourcesProcessed: number; chunksReindexed: number; durationMs: number } {
  const start = Date.now();
  const rows = db
    .prepare(
      `SELECT c.id, c.heading, c.content, s.title
       FROM indexed_chunks c
       JOIN knowledge_sources s ON s.id = c.source_id`
    )
    .all() as Array<{ id: number; heading: string; content: string; title: string }>;

  const updateChunk = db.prepare(
    'UPDATE indexed_chunks SET tokens_json = ?, embedding_json = ? WHERE id = ?'
  );

  const tx = db.transaction(() => {
    for (const row of rows) {
      const text = `${row.title} — ${row.heading}: ${row.content}`;
      const tokens = tokenizeText(text);
      const embedding = computeLocalEmbedding(text);
      updateChunk.run(JSON.stringify(tokens), JSON.stringify(embedding), row.id);
    }
    db.prepare("UPDATE knowledge_sources SET status = 'indexed', retrieved_at = datetime('now')").run();
  });
  tx();

  const sourcesCount = (db.prepare('SELECT COUNT(*) as c FROM knowledge_sources').get() as { c: number }).c;
  return {
    sourcesProcessed: sourcesCount,
    chunksReindexed: rows.length,
    durationMs: Date.now() - start,
  };
}

/**
 * Full Hybrid Search:
 * Metadata filter -> Okapi BM25 + Dense Cosine Vector Similarity -> Reciprocal Rank Fusion (RRF) -> Evidence Reranking
 */
export function hybridSearch(
  query: string,
  options: { topK?: number; academicYear?: string; sourceType?: string } = {}
): RetrievedEvidence[] {
  const topK = options.topK ?? 6;
  const queryTokens = tokenizeText(query);
  if (queryTokens.length === 0) return [];

  let sql = `
    SELECT c.id as chunk_id, c.source_id, c.heading, c.content, c.tokens_json, c.embedding_json, c.page_number,
           s.title, s.official_url, s.academic_year, s.published_date, s.retrieved_at, s.verification_status, s.source_type
    FROM indexed_chunks c
    JOIN knowledge_sources s ON s.id = c.source_id
    WHERE s.status = 'indexed'
  `;
  const sqlParams: string[] = [];
  if (options.academicYear) {
    sql += ' AND s.academic_year = ?';
    sqlParams.push(options.academicYear);
  }
  if (options.sourceType) {
    sql += ' AND s.source_type = ?';
    sqlParams.push(options.sourceType);
  }

  const rows = db.prepare(sql).all(...sqlParams) as RawChunkRow[];
  if (rows.length === 0) return [];

  // Parse tokens and compute corpus stats for Okapi BM25
  const parsedDocs = rows.map((r) => {
    const tokens: string[] = JSON.parse(r.tokens_json || '[]');
    const embedding: number[] = JSON.parse(r.embedding_json || '[]');
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    return { row: r, tokens, tf, len: tokens.length || 1, embedding };
  });

  const N = parsedDocs.length;
  const avgLen = parsedDocs.reduce((acc, d) => acc + d.len, 0) / N;
  const df = new Map<string, number>();
  for (const qTok of new Set(queryTokens)) {
    let count = 0;
    for (const d of parsedDocs) {
      if (d.tf.has(qTok)) count += 1;
    }
    df.set(qTok, count);
  }

  const k1 = 1.5;
  const b = 0.75;
  const queryVec = computeLocalEmbedding(query);

  const scored = parsedDocs.map((doc) => {
    let bm25 = 0;
    for (const qTok of queryTokens) {
      const f = doc.tf.get(qTok) || 0;
      if (f === 0) continue;
      const docFreq = df.get(qTok) || 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      bm25 += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * doc.len) / avgLen)));
    }
    const vecSim = cosineSimilarity(queryVec, doc.embedding);
    return { doc, bm25, vecSim };
  });

  const bm25Ranked = [...scored].sort((a, b2) => b2.bm25 - a.bm25);
  const vecRanked = [...scored].sort((a, b2) => b2.vecSim - a.vecSim);

  const bm25RankMap = new Map<number, number>();
  bm25Ranked.forEach((item, idx) => bm25RankMap.set(item.doc.row.chunk_id, idx + 1));

  const vecRankMap = new Map<number, number>();
  vecRanked.forEach((item, idx) => vecRankMap.set(item.doc.row.chunk_id, idx + 1));

  const rrfK = 60;
  const fused = scored
    .map((item) => {
      const id = item.doc.row.chunk_id;
      const rBm25 = bm25RankMap.get(id) ?? N;
      const rVec = vecRankMap.get(id) ?? N;
      let rrf = 1 / (rrfK + rBm25) + 1 / (rrfK + rVec);

      // Evidence reranking boost: heading coverage + verification freshness
      const headingLower = `${item.doc.row.title} ${item.doc.row.heading}`.toLowerCase();
      let headingHits = 0;
      for (const t of new Set(queryTokens)) {
        if (headingLower.includes(t)) headingHits += 1;
      }
      rrf += headingHits * 0.004;
      if (item.doc.row.verification_status === 'verified_current') rrf += 0.002;
      if (item.doc.row.verification_status === 'stale') rrf -= 0.003;

      return {
        chunkId: item.doc.row.chunk_id,
        sourceId: item.doc.row.source_id,
        title: item.doc.row.title,
        heading: item.doc.row.heading,
        content: item.doc.row.content,
        officialUrl: item.doc.row.official_url,
        academicYear: item.doc.row.academic_year,
        publishedDate: item.doc.row.published_date,
        retrievedAt: item.doc.row.retrieved_at,
        verificationStatus: item.doc.row.verification_status,
        pageNumber: item.doc.row.page_number,
        bm25Score: Number(item.bm25.toFixed(4)),
        vectorScore: Number(item.vecSim.toFixed(4)),
        rrfScore: Number(rrf.toFixed(5)),
      };
    })
    .filter((item) => item.bm25Score > 0 || item.vectorScore > 0.14)
    .sort((a, b2) => b2.rrfScore - a.rrfScore)
    .slice(0, topK);

  return fused;
}
