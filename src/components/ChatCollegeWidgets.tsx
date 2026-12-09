import React from 'react';
import { Bookmark, CheckCircle2, ExternalLink, GitCompare, Loader2 } from 'lucide-react';
import { evaluateRankFit, usePortal } from '../context/PortalContext';
import { formatRupees, isSafeHttpUrl, type AgentEventItem, type WidgetCollegeCard } from '../types/portal';

export function FitBadge({ closingRank, userRank }: { closingRank?: number | null; userRank?: number | null }) {
  const band = evaluateRankFit(closingRank, userRank);
  if (band === 'Merit') return null;

  const styles =
    band === 'Safe'
      ? 'border-[#16794B]/30 bg-[#ECFDF3] text-[#16794B] dark:border-emerald-700/50 dark:bg-emerald-950/50 dark:text-emerald-300'
      : band === 'Target'
      ? 'border-[#071830]/30 bg-[#D2B07E]/80 text-[#071830] dark:border-[#B57E42]/40 dark:bg-[#B57E42]/35 dark:text-[#E9D4B5]'
      : 'border-[#A15C00]/30 bg-[#FFF9EB] text-[#A15C00] dark:border-amber-700/50 dark:bg-amber-950/50 dark:text-amber-300';

  const label = band === 'Safe' ? 'Historically Safer' : band === 'Target' ? 'Target Fit' : 'Reach / Aspirational';

  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${styles}`}>
      {label}
    </span>
  );
}

/**
 * Live Reasoning Trace Pills shown while AI is executing Hybrid RAG, Cutoff checks, or Live Web Search
 */
export function LiveReasoningTrace({
  activeStep,
  completedEvents,
  liveWebEnabled,
}: {
  activeStep: string;
  completedEvents: AgentEventItem[];
  liveWebEnabled: boolean;
}) {
  if (!activeStep && completedEvents.length === 0) return null;

  const steps: Array<{ label: string; done: boolean; ms?: number }> = [];
  for (const ev of completedEvents) {
    steps.push({
      label: ev.agent.replace(' Agent', '').replace(' Engine', ''),
      done: true,
      ms: ev.durationMs,
    });
  }
  if (activeStep) {
    steps.push({
      label: activeStep.replace(/^Running\s+/i, '').replace(/\.\.\.$/, ''),
      done: false,
    });
  } else if (liveWebEnabled && steps.length === 0) {
    steps.push({ label: 'Verifying APSCHE / NMC & Hybrid RRF', done: false });
  }

  return (
    <div className="mb-3 flex flex-wrap items-center gap-1.5">
      {steps.map((s, i) => (
        <span
          key={`${s.label}-${i}`}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
            s.done
              ? 'border-[#16794B]/25 bg-[#ECFDF3] text-[#16794B] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-[#071830]/30 bg-[#D2B07E]/80 text-[#071830] dark:border-[#B57E42]/40 dark:bg-[#B57E42]/30 dark:text-[#E9D4B5]'
          }`}
        >
          {s.done ? <CheckCircle2 className="h-3 w-3 shrink-0" /> : <Loader2 className="h-3 w-3 shrink-0 animate-spin" />}
          <span>{s.label}</span>
          {typeof s.ms === 'number' && s.ms > 0 && (
            <span className="font-mono text-[10px] opacity-75">{s.ms}ms</span>
          )}
        </span>
      ))}
    </div>
  );
}

/**
 * Generative UI Inline Cutoff & Fee Cards inside AI Assistant & AI Side-Drawer
 */
export function GenerativeCollegeCards({
  colleges,
  compact = false,
}: {
  colleges?: WidgetCollegeCard[];
  compact?: boolean;
}) {
  const { savedCollegeIds, toggleSaveCollege, compareCodes, toggleCompareCode, studentContext } = usePortal();

  if (!colleges || colleges.length === 0) return null;

  return (
    <div className="mt-4 border-t border-[#B57E42]/65 pt-3 dark:border-[#B57E42]/40">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#273B56] dark:text-[#E9D4B5]">
        Interactive College &amp; Fee Cards (Synced Live)
      </p>
      <div className={`grid gap-2.5 ${compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {colleges.map((col) => {
          const isSaved = typeof col.id === 'number' && savedCollegeIds.includes(col.id);
          const isCompared = compareCodes.includes(col.code.toUpperCase());

          return (
            <div
              key={col.code}
              className="rounded-lg border border-[#B57E42]/65 bg-[#F4E7D3] p-3 text-xs flex flex-col justify-between gap-2 dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-mono font-semibold text-[#8C5C27] dark:text-[#DFC399]">
                      {col.stream || 'Institution'} · {col.code}
                    </p>
                    <p className="font-semibold text-[#071830] dark:text-white leading-snug line-clamp-2">
                      {col.name}
                    </p>
                  </div>
                  <FitBadge closingRank={col.closing_rank} userRank={studentContext.rank} />
                </div>

                <div className="mt-2 grid grid-cols-3 gap-1.5 rounded bg-[#DFC399] p-2 border border-[#B57E42]/65/80 font-mono text-[11px] tabular-nums dark:bg-[#101F30] dark:border-[#B57E42]/40">
                  <div>
                    <span className="block text-[9px] font-sans text-[#273B56] dark:text-[#E9D4B5]">Tuition/yr</span>
                    <span className="font-semibold text-[#071830] dark:text-white">
                      {formatRupees(col.annual_tuition_fee)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[9px] font-sans text-[#273B56] dark:text-[#E9D4B5]">Hostel/yr</span>
                    <span className="text-[#071830] dark:text-[#F4E7D3]">
                      {formatRupees(col.hostel_fee_annual)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[9px] font-sans text-[#273B56] dark:text-[#E9D4B5]">Closing</span>
                    <span className="font-semibold text-[#071830] dark:text-[#DFC399]">
                      {col.closing_rank ? col.closing_rank.toLocaleString('en-IN') : 'Merit'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {typeof col.id === 'number' && (
                  <button
                    type="button"
                    onClick={() => toggleSaveCollege(col.id!)}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                      isSaved
                        ? 'border-[#071830] bg-[#D2B07E]/80 text-[#071830] dark:bg-[#B57E42]/35 dark:text-[#DFC399]'
                        : 'border-[#B57E42]/65 bg-[#DFC399] text-[#071830] hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#101F30] dark:text-[#F4E7D3]'
                    }`}
                  >
                    <Bookmark className="h-3 w-3" />
                    {isSaved ? 'Saved' : 'Save'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => toggleCompareCode(col.code)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                    isCompared
                      ? 'border-[#071830] bg-[#071830] text-white'
                      : 'border-[#B57E42]/65 bg-[#DFC399] text-[#071830] hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#101F30] dark:text-[#F4E7D3]'
                  }`}
                >
                  <GitCompare className="h-3 w-3" />
                  {isCompared ? 'In Compare' : 'Compare'}
                </button>
                {isSafeHttpUrl(col.official_url) && (
                  <a
                    href={col.official_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-auto inline-flex items-center gap-1 rounded bg-[#071830] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#101F30] whitespace-nowrap"
                  >
                    Official Portal <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
