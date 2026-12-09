import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { apiFetch } from '../services/api';
import {
  formatVerificationLabel,
  isSafeHttpUrl,
  type KnowledgeSourceItem,
  type RetrievedCitation,
} from '../types/portal';

interface KnowledgeResponse {
  sources: KnowledgeSourceItem[];
  stats: {
    total_sources: number;
    total_chunks: number;
    total_colleges: number;
    total_cutoffs: number;
  };
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'what',
  'which',
  'are',
  'how',
  'can',
  'about',
  'into',
]);

const SAMPLE_RAG_QUERIES = [
  'AP EAPCET web counselling steps and Vijayawada CSE cutoffs',
  'Jnanabhumi Post-Matric scholarship income limit and eligibility',
  'NEET UG MBBS AP counselling documents and fee structure',
];

function extractCycleStartYear(cycle: string | undefined): number | null {
  if (!cycle) return null;
  const match = cycle.match(/(20\d{2})/);
  return match ? Number(match[1]) : null;
}

function getFreshnessStatus(
  docCycle: string | undefined,
  publishedDate: string | undefined,
  activeCycle: string
): { isOlder: boolean; label: string; detail: string } {
  const activeStart = extractCycleStartYear(activeCycle) ?? 2026;
  const docStart = extractCycleStartYear(docCycle);
  const pubYear = publishedDate ? extractCycleStartYear(publishedDate) : null;

  if ((docStart !== null && docStart < activeStart) || (pubYear !== null && pubYear < activeStart)) {
    return {
      isOlder: true,
      label: `Older than ${activeCycle}`,
      detail: `Cycle ${docCycle || 'unknown'}${publishedDate ? ` · Published ${publishedDate}` : ''} — verify updates for Cycle ${activeCycle}`,
    };
  }

  return {
    isOlder: false,
    label: `Current (${activeCycle})`,
    detail: `Aligned with active Cycle ${activeCycle}`,
  };
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const terms = Array.from(
    new Set(
      query
        .toLowerCase()
        .split(/[^a-z0-9]+/i)
        .filter((t) => t.length >= 3 && !STOP_WORDS.has(t))
    )
  );
  if (terms.length === 0) return text;

  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);

  return parts.map((part, idx) => {
    const isMatch = terms.some((t) => part.toLowerCase() === t);
    if (isMatch) {
      return (
        <mark
          key={idx}
          className="rounded bg-amber-200/80 px-0.5 font-medium text-[#071830] dark:bg-amber-500/30 dark:text-amber-100"
        >
          {part}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function KnowledgeCenterPage() {
  const { user, academicYear: activeCycle } = usePortal();
  const currentCycle = activeCycle || '2026-27';
  const [data, setData] = useState<KnowledgeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Hybrid RAG search inspector
  const [ragQuery, setRagQuery] = useState(SAMPLE_RAG_QUERIES[0]);
  const [executedQuery, setExecutedQuery] = useState('');
  const [ragResults, setRagResults] = useState<RetrievedCitation[]>([]);
  const [searching, setSearching] = useState(false);

  // Admin ingest form
  const [title, setTitle] = useState('');
  const [officialUrl, setOfficialUrl] = useState('');
  const [ingestAcademicYear, setIngestAcademicYear] = useState(currentCycle);
  const [content, setContent] = useState('');
  const [ingestStatus, setIngestStatus] = useState('');
  const [ingestError, setIngestError] = useState('');
  const [reindexing, setReindexing] = useState(false);

  const loadSources = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<KnowledgeResponse>('/knowledge/sources');
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  const executeHybridSearch = useCallback(async (queryText: string) => {
    const cleaned = queryText.trim();
    if (!cleaned) return;
    setSearching(true);
    setExecutedQuery(cleaned);
    try {
      const res = await apiFetch<{ results: RetrievedCitation[] }>('/knowledge/search', {
        method: 'POST',
        body: JSON.stringify({ query: cleaned, top_k: 5 }),
      });
      setRagResults(res.results || []);
    } catch {
      setRagResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  async function runHybridSearch(e: React.FormEvent) {
    e.preventDefault();
    await executeHybridSearch(ragQuery);
  }

  // Compute rank positions and normalized score ceilings for the visual Scoring Inspector
  const inspectorMetrics = useMemo(() => {
    if (ragResults.length === 0) {
      return {
        maxBm25: 1,
        maxVec: 1,
        maxRrf: 1,
        bm25RankById: new Map<number, number>(),
        vecRankById: new Map<number, number>(),
      };
    }
    const maxBm25 = Math.max(...ragResults.map((r) => r.bm25Score || 0), 0.0001);
    const maxVec = Math.max(...ragResults.map((r) => r.vectorScore || 0), 0.0001);
    const maxRrf = Math.max(...ragResults.map((r) => r.rrfScore || 0), 0.0001);

    const bm25Order = [...ragResults].sort((a, b) => (b.bm25Score || 0) - (a.bm25Score || 0));
    const vecOrder = [...ragResults].sort((a, b) => (b.vectorScore || 0) - (a.vectorScore || 0));

    const bm25RankById = new Map<number, number>();
    bm25Order.forEach((r, idx) => bm25RankById.set(r.chunkId, idx + 1));
    const vecRankById = new Map<number, number>();
    vecOrder.forEach((r, idx) => vecRankById.set(r.chunkId, idx + 1));

    return { maxBm25, maxVec, maxRrf, bm25RankById, vecRankById };
  }, [ragResults]);

  async function handleIngest(e: React.FormEvent) {
    e.preventDefault();
    setIngestStatus('');
    setIngestError('');
    try {
      const res = await apiFetch<{ duplicate: boolean; chunkCount: number; warning?: string }>(
        '/knowledge/ingest',
        {
          method: 'POST',
          body: JSON.stringify({
            title,
            official_url: officialUrl,
            academic_year: ingestAcademicYear,
            content,
            verification_status: 'verified_current',
          }),
        }
      );
      if (res.duplicate) {
        setIngestStatus('Duplicate content hash detected — document is already indexed.');
      } else {
        setIngestStatus(`Indexed successfully into ${res.chunkCount} chunk(s). ${res.warning || ''}`);
        setTitle('');
        setOfficialUrl('');
        setContent('');
        await loadSources();
      }
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : 'Ingestion failed.');
    }
  }

  async function handleReindex() {
    setReindexing(true);
    setIngestStatus('');
    setIngestError('');
    try {
      const res = await apiFetch<{ sourcesProcessed: number; chunksReindexed: number; durationMs: number }>(
        '/knowledge/reindex',
        { method: 'POST' }
      );
      setIngestStatus(
        `Rebuilt BM25 & vector index for ${res.chunksReindexed} chunks across ${res.sourcesProcessed} sources in ${res.durationMs}ms.`
      );
      await loadSources();
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : 'Reindex failed.');
    } finally {
      setReindexing(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
            Knowledge Center &amp; RAG Index
          </h1>
          <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
            Live database coverage, indexed admission documents, Cycle {currentCycle} freshness verification, and interactive BM25 + Dense Vector + RRF scoring inspector.
          </p>
        </div>
        {user?.role === 'admin' && (
          <button
            type="button"
            onClick={handleReindex}
            disabled={reindexing}
            className="inline-flex items-center gap-2 rounded-md bg-[#071830] px-4 py-2 text-xs font-medium text-white hover:bg-[#101F30] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reindexing ? 'animate-spin' : ''}`} />
            {reindexing ? 'Reindexing...' : 'Rebuild Hybrid Index'}
          </button>
        )}
      </div>

      {/* Live Database Coverage Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Indexed Knowledge Sources', value: data?.stats.total_sources ?? 0 },
          { label: 'Vector & BM25 Chunks', value: data?.stats.total_chunks ?? 0 },
          { label: 'Institutional Profiles', value: data?.stats.total_colleges ?? 0 },
          { label: 'Historical Cutoff Records', value: data?.stats.total_cutoffs ?? 0 },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-4 dark:border-[#B57E42]/40 dark:bg-[#101F30]"
          >
            <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">{kpi.label}</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#071830] dark:text-white">
              {kpi.value.toLocaleString('en-IN')}
            </p>
          </div>
        ))}
      </div>

      {/* Interactive Hybrid Retrieval Scoring Inspector */}
      <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
              Interactive Hybrid Retrieval Scoring Inspector (BM25 + Dense Vector + RRF)
            </h2>
            <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
              Inspect side-by-side lexical rank, semantic similarity, fused RRF rank, highlighted chunk matches, and Cycle {currentCycle} freshness alerts.
            </p>
          </div>
        </div>

        <form onSubmit={runHybridSearch} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={ragQuery}
            onChange={(e) => setRagQuery(e.target.value)}
            placeholder="Query indexed admission guides, cutoffs, scholarships, or JoSAA rules..."
            className="flex-1 rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
          />
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#071830] px-4 py-2 text-sm font-medium text-white hover:bg-[#101F30] whitespace-nowrap"
          >
            <Search className="h-4 w-4" />
            {searching ? 'Running Inspector...' : 'Run Hybrid Retrieval'}
          </button>
        </form>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#273B56] dark:text-[#E9D4B5]">Try:</span>
          {SAMPLE_RAG_QUERIES.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setRagQuery(sample);
                executeHybridSearch(sample);
              }}
              className="rounded border border-[#B57E42]/65 bg-[#F4E7D3] px-2 py-0.5 text-[11px] text-[#071830] hover:border-[#071830] hover:text-[#071830] dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-[#E9D4B5]"
            >
              {sample}
            </button>
          ))}
        </div>

        {ragResults.length > 0 && (
          <div className="mt-5 space-y-3 border-t border-[#B57E42]/65 pt-4 dark:border-[#B57E42]/40">
            {ragResults.map((r, idx) => {
              const bm25Rank = inspectorMetrics.bm25RankById.get(r.chunkId) ?? idx + 1;
              const vecRank = inspectorMetrics.vecRankById.get(r.chunkId) ?? idx + 1;
              const bm25Pct = Math.min(100, Math.round(((r.bm25Score || 0) / inspectorMetrics.maxBm25) * 100));
              const vecPct = Math.min(100, Math.round(((r.vectorScore || 0) / inspectorMetrics.maxVec) * 100));
              const rrfPct = Math.min(100, Math.round(((r.rrfScore || 0) / inspectorMetrics.maxRrf) * 100));
              const freshness = getFreshnessStatus(r.academicYear, r.publishedDate, currentCycle);

              return (
                <article
                  key={r.chunkId}
                  className="rounded-lg border border-[#B57E42]/65 bg-[#F4E7D3] p-4 dark:border-[#B57E42]/40 dark:bg-[#071830]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#071830] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                          RRF #{idx + 1}
                        </span>
                        <h3 className="text-sm font-semibold text-[#071830] dark:text-white">
                          {r.title} — {r.heading}
                        </h3>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
                        Chunk #{r.chunkId} · Page {r.pageNumber} · {formatVerificationLabel(r.verificationStatus)} ·
                        Published {r.publishedDate || 'Unavailable'} · Retrieved {r.retrievedAt?.slice(0, 10) || '—'}
                      </p>
                    </div>

                    {freshness.isOlder ? (
                      <span
                        title={freshness.detail}
                        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-300"
                      >
                        <AlertTriangle className="h-3 w-3" />
                        {freshness.label}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded border border-[#16794B]/30 bg-[#E8F5EE] px-2 py-0.5 text-[11px] font-semibold text-[#16794B] dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        {freshness.label}
                      </span>
                    )}
                  </div>

                  {/* Side-by-side Split Score Bars */}
                  <div className="mt-3 grid grid-cols-1 gap-3 rounded-md border border-[#B57E42]/65 bg-[#DFC399] p-3 sm:grid-cols-3 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
                    <div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#071830] dark:text-[#E9D4B5]">
                          BM25 Lexical <span className="text-[#273B56] dark:text-[#475E7A]">(#{bm25Rank})</span>
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-[#071830] dark:text-[#DFC399]">
                          {Number(r.bm25Score || 0).toFixed(4)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F1E1C6] dark:bg-[#071830]">
                        <div
                          className="h-full rounded-full bg-[#071830]"
                          style={{ width: `${Math.max(4, bm25Pct)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#071830] dark:text-[#E9D4B5]">
                          Dense Vector <span className="text-[#273B56] dark:text-[#475E7A]">(#{vecRank})</span>
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-[#071830] dark:text-[#DFC399]">
                          {Number(r.vectorScore || 0).toFixed(4)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F1E1C6] dark:bg-[#071830]">
                        <div
                          className="h-full rounded-full bg-[#071830]"
                          style={{ width: `${Math.max(4, vecPct)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#071830] dark:text-[#E9D4B5]">
                          Combined RRF <span className="text-[#273B56] dark:text-[#475E7A]">(#{idx + 1})</span>
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-[#16794B] dark:text-emerald-400">
                          {Number(r.rrfScore || 0).toFixed(4)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F1E1C6] dark:bg-[#071830]">
                        <div
                          className="h-full rounded-full bg-[#16794B]"
                          style={{ width: `${Math.max(4, rrfPct)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Highlighted Matching Chunk Content */}
                  <p className="mt-3 text-xs leading-relaxed text-[#071830] dark:text-[#E9D4B5]">
                    {renderHighlightedText(r.content, executedQuery || ragQuery)}
                  </p>

                  {freshness.isOlder && (
                    <p className="mt-2 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      Freshness Advisory: {freshness.detail}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Indexed Sources Table */}
      <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] overflow-hidden dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <div className="border-b border-[#B57E42]/65 px-5 py-3.5 dark:border-[#B57E42]/40">
          <h2 className="text-sm font-semibold text-[#071830] dark:text-white">Indexed Knowledge Sources</h2>
        </div>
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-6 text-sm text-[#273B56]">Loading indexed sources...</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#B57E42]/65 bg-[#F4E7D3] font-semibold text-[#273B56] dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-[#E9D4B5]">
                <tr>
                  <th className="px-4 py-3">Document Title</th>
                  <th className="px-4 py-3">Cycle</th>
                  <th className="px-4 py-3">Freshness</th>
                  <th className="px-4 py-3">Published Date</th>
                  <th className="px-4 py-3">Indexed Date</th>
                  <th className="px-4 py-3 text-right">Chunks</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3 text-right">Official URL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
                {(data?.sources || []).map((src) => {
                  const freshness = getFreshnessStatus(src.academic_year, src.published_date, currentCycle);
                  return (
                    <tr key={src.id}>
                      <td className="px-4 py-3 font-medium text-[#071830] dark:text-white">{src.title}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{src.academic_year}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {freshness.isOlder ? (
                          <span
                            title={freshness.detail}
                            className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            Older Cycle
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-[#E8F5EE] px-2 py-0.5 text-[11px] font-medium text-[#16794B] dark:bg-emerald-950/40 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            Current
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{src.published_date || 'Unavailable'}</td>
                      <td className="px-4 py-3 font-mono whitespace-nowrap">{src.retrieved_at.slice(0, 10)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{src.chunk_count}</td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium text-[#16794B] dark:text-emerald-400">
                        {formatVerificationLabel(src.verification_status)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isSafeHttpUrl(src.official_url) ? (
                          <a
                            href={src.official_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#071830] hover:underline"
                          >
                            Open <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-[#273B56]">Unavailable</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Admin Ingestion Panel */}
      {user?.role === 'admin' && (
        <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-[#071830]" />
            <h2 className="text-base font-semibold text-[#071830] dark:text-white">
              Admin Knowledge Ingestion (Text or Allowed Official URL)
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5]">
            Documents undergo heading-aware chunking, SHA-256 duplicate checks, prompt-injection sanitization, and immediate BM25 + vector indexing.
          </p>

          <form onSubmit={handleIngest} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="ing-title" className="block text-xs font-medium">
                  Document Title
                </label>
                <input
                  id="ing-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. AP EAPCET 2026 Fee Notification"
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
                />
              </div>
              <div>
                <label htmlFor="ing-url" className="block text-xs font-medium">
                  Official Source URL
                </label>
                <input
                  id="ing-url"
                  type="url"
                  value={officialUrl}
                  onChange={(e) => setOfficialUrl(e.target.value)}
                  placeholder="https://cets.apsche.ap.gov.in/"
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
                />
              </div>
              <div>
                <label htmlFor="ing-year" className="block text-xs font-medium">
                  Academic Year
                </label>
                <input
                  id="ing-year"
                  type="text"
                  value={ingestAcademicYear}
                  onChange={(e) => setIngestAcademicYear(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="ing-content" className="block text-xs font-medium">
                Document Text (Leave blank to fetch safe Official URL above)
              </label>
              <textarea
                id="ing-content"
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Paste verified admission notification text, fee table, or brochure content..."
                className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
              />
            </div>

            {ingestStatus && <p className="text-xs font-medium text-[#16794B] dark:text-emerald-400">{ingestStatus}</p>}
            {ingestError && <p className="text-xs font-medium text-[#B42318] dark:text-red-400">{ingestError}</p>}

            <button
              type="submit"
              className="rounded-md bg-[#071830] px-4 py-2 text-sm font-medium text-white hover:bg-[#101F30]"
            >
              Ingest &amp; Index Document
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
