import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  GitCompare,
  GripVertical,
  MessageSquare,
  Plus,
  Trash2,
} from 'lucide-react';
import { FitBadge } from '../components/ChatCollegeWidgets';
import { evaluateRankFit, usePortal } from '../context/PortalContext';
import { apiFetch } from '../services/api';
import { formatRupees, isSafeHttpUrl, type CollegeSummary } from '../types/portal';

export function SavedCollegesPage() {
  const navigate = useNavigate();
  const {
    savedCollegeIds,
    toggleSaveCollege,
    reorderSavedColleges,
    toggleCompareCode,
    setCompareCodes,
    compareCodes,
    studentContext,
    openAiDrawer,
  } = usePortal();

  const [allColleges, setAllColleges] = useState<CollegeSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [quickAddId, setQuickAddId] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ colleges: CollegeSummary[] }>(`/colleges?category=${encodeURIComponent(studentContext.category || 'OC')}`)
      .then((d) => setAllColleges(d.colleges || []))
      .catch(() => setAllColleges([]))
      .finally(() => setLoading(false));
  }, [studentContext.category]);

  // Resolve ordered saved colleges from catalog
  const orderedColleges = useMemo(() => {
    const byId = new Map<number, CollegeSummary>();
    for (const c of allColleges) byId.set(c.id, c);
    return savedCollegeIds.map((id) => byId.get(id)).filter((c): c is CollegeSummary => Boolean(c));
  }, [allColleges, savedCollegeIds]);

  const availableToAdd = useMemo(
    () => allColleges.filter((c) => !savedCollegeIds.includes(c.id)),
    [allColleges, savedCollegeIds]
  );

  // Real-time portfolio stats recalculated against live Rank & Category
  const stats = useMemo(() => {
    let safe = 0;
    let target = 0;
    let reach = 0;
    let tuitionSum = 0;
    let tuitionCount = 0;
    let hostelSum = 0;
    let hostelCount = 0;

    for (const c of orderedColleges) {
      const band = evaluateRankFit(c.closing_rank, studentContext.rank);
      if (band === 'Safe') safe += 1;
      else if (band === 'Target') target += 1;
      else if (band === 'Reach') reach += 1;

      if (c.annual_tuition_fee !== null) {
        tuitionSum += c.annual_tuition_fee;
        tuitionCount += 1;
      }
      if (c.hostel_fee_annual !== null) {
        hostelSum += c.hostel_fee_annual;
        hostelCount += 1;
      }
    }
    const avgAnnualTuition = tuitionCount > 0 ? Math.round(tuitionSum / tuitionCount) : 0;
    const avgAnnualHostel = hostelCount > 0 ? Math.round(hostelSum / hostelCount) : 0;
    return {
      safe,
      target,
      reach,
      avgAnnualTuition,
      avgAnnualHostel,
      estFourYearTotal: (avgAnnualTuition + avgAnnualHostel) * 4,
    };
  }, [orderedColleges, studentContext.rank]);

  function moveOption(fromIdx: number, toIdx: number) {
    if (toIdx < 0 || toIdx >= orderedColleges.length || fromIdx === toIdx) return;
    const nextIds = orderedColleges.map((c) => c.id);
    const [moved] = nextIds.splice(fromIdx, 1);
    nextIds.splice(toIdx, 0, moved);
    reorderSavedColleges(nextIds);
  }

  function handleQuickAdd() {
    const id = Number(quickAddId);
    if (!id) return;
    void toggleSaveCollege(id);
    setQuickAddId('');
  }

  function handleSeedSampleOptions() {
    const matching = allColleges
      .filter((c) =>
        studentContext.stream
          ? c.stream.toLowerCase().includes(studentContext.stream.split(' ')[0].toLowerCase())
          : true
      )
      .slice(0, 5);
    const ids = (matching.length > 0 ? matching : allColleges.slice(0, 5)).map((c) => c.id);
    reorderSavedColleges(ids);
  }

  function handleCompareTop4() {
    const topCodes = orderedColleges.slice(0, 4).map((c) => c.code);
    if (topCodes.length > 0) {
      setCompareCodes(topCodes);
      navigate('/compare');
    }
  }

  function handleAiAuditOrder() {
    const listSummary = orderedColleges
      .map(
        (c, idx) =>
          `#${idx + 1} ${c.short_name} (${c.code}, Closing ${c.closing_rank || 'Merit'}, Tuition ${formatRupees(c.annual_tuition_fee)}/yr)`
      )
      .join('; ');
    openAiDrawer(
      `Audit my ${studentContext.examCode.replace(/_/g, ' ')} web counselling option preference order for Rank ${studentContext.rank || 15000} (${studentContext.category}): ${listSummary}. Should I reorder any Reach, Target, or Safe options, and what are the fee/hostel trade-offs?`
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
            Saved Colleges &amp; Web Counselling Option Simulator
          </h1>
          <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
            Drag and drop your shortlisted colleges to simulate AP/TG EAPCET &amp; NEET UG web option order. Reach / Target / Safe fit and fee totals recalculate live for Rank{' '}
            <strong className="font-mono text-[#071830] dark:text-[#DFC399]">
              {studentContext.rank ? studentContext.rank.toLocaleString('en-IN') : 'Any'}
            </strong>{' '}
            ({studentContext.category}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {orderedColleges.length >= 2 && (
            <>
              <button
                type="button"
                onClick={handleCompareTop4}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#B57E42]/65 bg-[#DFC399] px-3.5 py-2 text-xs font-semibold text-[#071830] hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#101F30] dark:text-white"
              >
                <GitCompare className="h-3.5 w-3.5 text-[#071830]" /> Compare Top {Math.min(4, orderedColleges.length)}
              </button>
              <button
                type="button"
                onClick={handleAiAuditOrder}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#071830] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#101F30]"
              >
                <MessageSquare className="h-3.5 w-3.5" /> Audit Order with AI
              </button>
            </>
          )}
          <Link
            to="/colleges"
            className="rounded-md border border-[#B57E42]/65 bg-[#DFC399] px-3.5 py-2 text-xs font-medium text-[#071830] hover:bg-[#E9D4B5] dark:border-[#B57E42]/40 dark:bg-[#101F30] dark:text-[#F4E7D3]"
          >
            Browse Explorer
          </Link>
        </div>
      </div>

      {/* Real-Time Web Option Balance & Cost Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-3.5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <p className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">Safe Options</p>
          <p className="mt-1 font-mono text-xl font-bold text-[#16794B] dark:text-emerald-400">{stats.safe}</p>
        </div>
        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-3.5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <p className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">Target Options</p>
          <p className="mt-1 font-mono text-xl font-bold text-[#071830] dark:text-[#DFC399]">{stats.target}</p>
        </div>
        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-3.5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <p className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">Reach Options</p>
          <p className="mt-1 font-mono text-xl font-bold text-[#A15C00] dark:text-amber-300">{stats.reach}</p>
        </div>
        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-3.5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <p className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">Avg Tuition + Hostel / yr</p>
          <p className="mt-1 font-mono text-base font-bold text-[#071830] dark:text-white">
            {orderedColleges.length > 0 ? formatRupees(stats.avgAnnualTuition + stats.avgAnnualHostel) : '—'}
          </p>
        </div>
        <div className="col-span-2 lg:col-span-1 rounded-lg border border-[#071830]/30 bg-[#D2B07E]/80 p-3.5 dark:border-[#B57E42]/50 dark:bg-[#1B3252]/60">
          <p className="text-[11px] text-[#071830] dark:text-[#DFC399]">Est. 4-Yr Avg Total</p>
          <p className="mt-1 font-mono text-base font-bold text-[#071830] dark:text-white">
            {orderedColleges.length > 0 ? formatRupees(stats.estFourYearTotal) : '—'}
          </p>
        </div>
      </div>

      {/* Quick-Add Option Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-3.5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <select
          aria-label="Add college to web counselling option list"
          value={quickAddId}
          onChange={(e) => setQuickAddId(e.target.value)}
          className="flex-1 min-w-[240px] rounded-md border border-[#B57E42]/65 bg-[#DFC399] px-3 py-2 text-xs dark:border-[#B57E42]/40 dark:bg-[#071830]"
        >
          <option value="">+ Add an institution to your option preference list...</option>
          {availableToAdd.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.code} · {c.stream} · {formatRupees(c.annual_tuition_fee)}/yr)
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleQuickAdd}
          disabled={!quickAddId}
          className="inline-flex items-center gap-1 rounded-md bg-[#071830] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#101F30] disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" /> Add Option
        </button>
        {orderedColleges.length === 0 && allColleges.length > 0 && (
          <button
            type="button"
            onClick={handleSeedSampleOptions}
            className="rounded-md border border-[#B57E42]/65 px-3 py-2 text-xs font-medium text-[#071830] hover:bg-[#E9D4B5] dark:border-[#B57E42]/40 dark:text-[#F4E7D3]"
          >
            Load Top 5 {studentContext.stream} Options
          </button>
        )}
      </div>

      {loading ? (
        <div className="text-sm text-[#273B56]">Loading institutions...</div>
      ) : orderedColleges.length === 0 ? (
        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-8 text-center dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <p className="text-sm font-medium text-[#071830] dark:text-white">
            Your Web Counselling Option List is empty.
          </p>
          <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5]">
            Use the dropdown above, click <strong>Load Top 5</strong>, or click <strong>Save</strong> on any college in College Explorer or AI Chat.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {orderedColleges.map((col, idx) => {
            const annualCombined = (col.annual_tuition_fee ?? 0) + (col.hostel_fee_annual ?? 0);
            const isDragging = dragIdx === idx;
            const isOver = dragOverIdx === idx && dragIdx !== idx;

            return (
              <div
                key={col.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverIdx(idx);
                }}
                onDragLeave={() => setDragOverIdx(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIdx !== null) moveOption(dragIdx, idx);
                  setDragIdx(null);
                  setDragOverIdx(null);
                }}
                onDragEnd={() => {
                  setDragIdx(null);
                  setDragOverIdx(null);
                }}
                className={`rounded-lg border bg-[#DFC399] p-4 transition-all dark:bg-[#101F30] ${
                  isDragging
                    ? 'opacity-50 border-[#071830]'
                    : isOver
                    ? 'border-[#071830] ring-2 ring-[#B57E42]/40'
                    : 'border-[#B57E42]/65 dark:border-[#B57E42]/40'
                }`}
              >
                <div className="flex flex-wrap items-center gap-3">
                  {/* Drag Handle + Priority Number */}
                  <div className="flex items-center gap-2 shrink-0 cursor-grab active:cursor-grabbing">
                    <GripVertical className="h-4 w-4 text-[#475E7A]" />
                    <span className="flex h-7 w-8 items-center justify-center rounded bg-[#071830] font-mono text-xs font-bold text-white">
                      #{idx + 1}
                    </span>
                  </div>

                  {/* Institution Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-[#071830] dark:text-white">{col.name}</h2>
                      <FitBadge closingRank={col.closing_rank} userRank={studentContext.rank} />
                    </div>
                    <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                      <span className="font-semibold text-[#8C5C27] dark:text-[#DFC399]">{col.stream}</span>
                      {' · '}
                      <span className="font-mono">{col.code}</span> · {col.location} · Closing ({studentContext.category}):{' '}
                      <strong className="font-mono text-[#071830] dark:text-white">
                        {col.closing_rank ? col.closing_rank.toLocaleString('en-IN') : 'Merit'}
                      </strong>
                    </p>
                  </div>

                  {/* Fee Breakdown */}
                  <div className="text-right font-mono text-xs tabular-nums shrink-0">
                    <div className="font-semibold text-[#071830] dark:text-white">
                      {formatRupees(col.annual_tuition_fee)}/yr
                    </div>
                    <div className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
                      + Hostel {formatRupees(col.hostel_fee_annual)} ({formatRupees(annualCombined * 4)} / 4yr)
                    </div>
                  </div>

                  {/* Reorder & Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveOption(idx, idx - 1)}
                      disabled={idx === 0}
                      title="Move priority up"
                      className="rounded border border-[#B57E42]/65 p-1.5 text-[#273B56] hover:bg-[#E9D4B5] disabled:opacity-30 dark:border-[#B57E42]/40 dark:text-[#E9D4B5]"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveOption(idx, idx + 1)}
                      disabled={idx === orderedColleges.length - 1}
                      title="Move priority down"
                      className="rounded border border-[#B57E42]/65 p-1.5 text-[#273B56] hover:bg-[#E9D4B5] disabled:opacity-30 dark:border-[#B57E42]/40 dark:text-[#E9D4B5]"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleCompareCode(col.code)}
                      title="Toggle in Comparison"
                      className={`rounded border px-2 py-1 text-[11px] font-medium ${
                        compareCodes.includes(col.code)
                          ? 'border-[#071830] bg-[#071830] text-white'
                          : 'border-[#B57E42]/65 text-[#071830] hover:border-[#071830] dark:border-[#B57E42]/40'
                      }`}
                    >
                      {compareCodes.includes(col.code) ? 'Compared' : 'Compare'}
                    </button>
                    {isSafeHttpUrl(col.official_url) && (
                      <a
                        href={col.official_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open Official Portal"
                        className="rounded border border-[#B57E42]/65 p-1.5 text-[#071830] hover:bg-[#E9D4B5] dark:border-[#B57E42]/40"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleSaveCollege(col.id)}
                      title="Remove from option list"
                      className="rounded border border-[#B57E42]/65 p-1.5 text-[#B42318] hover:bg-[#FEF3F2] dark:border-[#B57E42]/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const HELP_LINKS = [
  { group: 'Andhra Pradesh', title: 'APSCHE Official Portal', url: 'https://apsche.ap.gov.in/', desc: 'Higher education policies, AFRC fee blocks, and official announcements.' },
  { group: 'Andhra Pradesh', title: 'AP EAPCET CET Portal', url: 'https://cets.apsche.ap.gov.in/', desc: 'Hall tickets, answer keys, and entrance rank cards.' },
  { group: 'Andhra Pradesh', title: 'AP EAPCET Web Counselling', url: 'https://eapcet-sche.aptonline.in/', desc: 'Processing fee payment, certificate verification, web options, and allotment.' },
  { group: 'Andhra Pradesh', title: 'Jnanabhumi Scholarship Portal', url: 'https://jnanabhumi.ap.gov.in/', desc: 'Post-matric tuition fee reimbursement and maintenance applications.' },
  { group: 'Telangana', title: 'TGCHE TG EAPCET Portal', url: 'https://eapcet.tsche.ac.in/', desc: 'Telangana EAPCET examination and counselling notifications.' },
  { group: 'Telangana', title: 'Telangana ePASS', url: 'https://telanganaepass.cgg.gov.in/', desc: 'State fee reimbursement and post-matric scholarships.' },
  { group: 'National (All India)', title: 'NTA JEE Main', url: 'https://jeemain.nta.nic.in/', desc: 'JEE Main registration, scorecards, and official information bulletins.' },
  { group: 'National (All India)', title: 'JoSAA Seat Allocation', url: 'https://josaa.nic.in/', desc: 'Official opening/closing ranks and choice filling for IITs, NITs, IIITs, and GFTIs.' },
  { group: 'National (All India)', title: 'National Scholarship Portal (NSP)', url: 'https://scholarships.gov.in/', desc: 'Central Sector, AICTE Pragati, and Saksham scholarship applications.' },
  { group: 'Accreditation', title: 'NIRF India Rankings', url: 'https://www.nirfindia.org/', desc: 'Ministry of Education institutional rankings and public data disclosures.' },
];

export function HelpPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
          Help, Responsible AI &amp; Official Links
        </h1>
        <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
          ResearchPilot AI is an independent student admission guidance tool. Always verify active dates, fee blocks, and submit official forms strictly on government or institutional websites listed below.
        </p>
      </div>

      <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 space-y-3 text-sm dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <h2 className="text-base font-semibold text-[#071830] dark:text-white">
          How to Verify Guidance &amp; Protect Your Privacy
        </h2>
        <ul className="list-disc pl-5 space-y-1.5 text-[#273B56] dark:text-[#E9D4B5]">
          <li>Historical closing ranks reflect prior counselling cycles and never guarantee future seat allotment.</li>
          <li>Check whether published fees include only Convener Tuition or also hostel, mess, and transport charges.</li>
          <li>Avoid uploading sensitive government identity numbers (such as Aadhaar) to any third-party guidance platform.</li>
          <li>Every factual AI response displays source citations and distinguishes publication dates from retrieval timestamps.</li>
        </ul>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {HELP_LINKS.map((item) => (
          <a
            key={item.url}
            href={isSafeHttpUrl(item.url) ? item.url : '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-start justify-between gap-3 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-4 hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#101F30]"
          >
            <div>
              <p className="text-xs font-medium text-[#8C5C27] dark:text-[#DFC399]">{item.group}</p>
              <p className="mt-0.5 text-sm font-semibold text-[#071830] dark:text-white">{item.title}</p>
              <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5]">{item.desc}</p>
            </div>
            <ExternalLink className="h-4 w-4 shrink-0 text-[#071830] mt-1" />
          </a>
        ))}
      </section>
    </div>
  );
}
