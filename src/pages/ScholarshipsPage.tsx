import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  Calculator,
  CheckCircle2,
  ExternalLink,
  PlusCircle,
  Sparkles,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { apiFetch } from '../services/api';
import {
  formatFeeRange,
  formatRupees,
  formatVerificationLabel,
  isSafeHttpUrl,
  type CollegeSummary,
  type ScholarshipItem,
} from '../types/portal';

const CATEGORIES = ['OC', 'EWS', 'BC-A', 'BC-B', 'BC-C', 'BC-D', 'BC-E', 'SC', 'ST'];

function estimateAnnualDeduction(scheme: ScholarshipItem, verifiedAnnualTuition: number): number {
  const combined = `${scheme.name} ${scheme.benefit_summary}`.toLowerCase();
  if (
    combined.includes('100%') ||
    combined.includes('full tuition') ||
    combined.includes('full convener') ||
    combined.includes('vidya deevena') ||
    combined.includes('post-matric') ||
    combined.includes('epass') ||
    combined.includes('reimbursement')
  ) {
    return verifiedAnnualTuition > 0 ? verifiedAnnualTuition : 70000;
  }
  const rupeeMatch = scheme.benefit_summary.match(/₹\s?([\d,]+)/);
  if (rupeeMatch) {
    const parsed = Number(rupeeMatch[1].replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return verifiedAnnualTuition > 0 ? Math.min(25000, verifiedAnnualTuition) : 20000;
}

function evaluateScholarshipMatch(
  scheme: ScholarshipItem,
  familyIncome: number | null,
  category: string,
  selectedCollege: CollegeSummary | undefined
): { eligible: boolean; reason: string; stateNote?: string } {
  // Income check
  if (familyIncome !== null && scheme.annual_income_limit !== null) {
    if (familyIncome > scheme.annual_income_limit) {
      return {
        eligible: false,
        reason: `Exceeds ${formatRupees(scheme.annual_income_limit)}/yr income cap`,
      };
    }
  }

  // Category check based on eligibility summary cues
  const eligText = `${scheme.name} ${scheme.eligibility_summary}`.toLowerCase();
  const cat = (category || 'OC').toUpperCase();
  const isOnlyScSt =
    (eligText.includes('sc/st') || eligText.includes('sc and st')) &&
    !eligText.includes('bc') &&
    !eligText.includes('ebc') &&
    !eligText.includes('oc') &&
    !eligText.includes('all');

  if (isOnlyScSt && cat !== 'SC' && cat !== 'ST') {
    return {
      eligible: false,
      reason: 'Targeted for SC/ST categories',
    };
  }

  let stateNote: string | undefined;
  if (
    selectedCollege &&
    scheme.scope !== 'All India' &&
    selectedCollege.state &&
    !scheme.scope.toLowerCase().includes(selectedCollege.state.toLowerCase())
  ) {
    stateNote = `Applies to ${scheme.scope} domicile/institutions`;
  }

  if (familyIncome !== null && scheme.annual_income_limit !== null) {
    return {
      eligible: true,
      reason: `Matches income ≤ ${formatRupees(scheme.annual_income_limit)} & ${cat}`,
      stateNote,
    };
  }

  return {
    eligible: true,
    reason: `Open to ${cat} (verify portal terms)`,
    stateNote,
  };
}

export function ScholarshipsPage() {
  const { savedCollegeIds, studentContext, updateStudentContext, openAiDrawer } = usePortal();
  const [scholarships, setScholarships] = useState<ScholarshipItem[]>([]);
  const [colleges, setColleges] = useState<CollegeSummary[]>([]);
  const [scopeFilter, setScopeFilter] = useState('');

  // Interactive 4-Year Cost Calculator
  const [selectedCollegeCode, setSelectedCollegeCode] = useState('');
  const [includeHostel, setIncludeHostel] = useState(true);
  const [estHostel, setEstHostel] = useState(82000);
  const [estTransport, setEstTransport] = useState(24000);
  const [estBooksMisc, setEstBooksMisc] = useState(12000);
  const [manualScholarshipOffset, setManualScholarshipOffset] = useState(0);
  const [appliedSchemeIds, setAppliedSchemeIds] = useState<number[]>([]);
  const hasAutoSelectedRef = useRef(false);

  // Fetch all scholarships for the selected scope (we highlight/sort live by studentContext.familyIncome & category)
  useEffect(() => {
    const params = new URLSearchParams();
    if (scopeFilter) params.set('scope', scopeFilter);
    apiFetch<{ scholarships: ScholarshipItem[] }>(`/scholarships?${params.toString()}`)
      .then((d) => setScholarships(d.scholarships || []))
      .catch(() => setScholarships([]));
  }, [scopeFilter]);

  useEffect(() => {
    apiFetch<{ colleges: CollegeSummary[] }>('/colleges')
      .then((d) => {
        const list = d.colleges || [];
        setColleges(list);
      })
      .catch(() => setColleges([]));
  }, []);

  // Partition saved shortlist (preserving simulator order) vs all other colleges
  const { savedColleges, otherColleges } = useMemo(() => {
    const byId = new Map<number, CollegeSummary>();
    colleges.forEach((c) => byId.set(c.id, c));
    const saved: CollegeSummary[] = [];
    const savedSet = new Set<number>();
    for (const id of savedCollegeIds) {
      const found = byId.get(id);
      if (found) {
        saved.push(found);
        savedSet.add(found.id);
      }
    }
    const others = colleges.filter((c) => !savedSet.has(c.id));
    return { savedColleges: saved, otherColleges: others };
  }, [colleges, savedCollegeIds]);

  // Auto-select first saved college on initial load (fallback to VRSE or first college)
  useEffect(() => {
    if (colleges.length === 0 || hasAutoSelectedRef.current) return;
    const preferred =
      savedColleges[0] || colleges.find((c) => c.code === 'VRSE') || colleges[0];
    if (preferred) {
      hasAutoSelectedRef.current = true;
      setSelectedCollegeCode(preferred.code);
      if (preferred.hostel_fee_annual) setEstHostel(preferred.hostel_fee_annual);
      setEstTransport(preferred.bus_fee_annual ?? 0);
    }
  }, [colleges, savedColleges]);

  function selectInstitution(code: string) {
    setSelectedCollegeCode(code);
    const found = colleges.find((c) => c.code === code);
    if (found) {
      setEstHostel(found.hostel_fee_annual ?? 0);
      setEstTransport(found.bus_fee_annual ?? 0);
    }
  }

  const selectedCollege = colleges.find((c) => c.code === selectedCollegeCode);
  const verifiedAnnualTuition = selectedCollege?.annual_tuition_fee ?? 0;
  const userAnnualLiving = (includeHostel ? estHostel : estTransport) + estBooksMisc;
  const annualGross = verifiedAnnualTuition + userAnnualLiving;

  // Evaluate eligibility and compute 1-click deduction totals
  const evaluatedSchemes = useMemo(() => {
    return scholarships
      .map((scheme) => {
        const match = evaluateScholarshipMatch(
          scheme,
          studentContext.familyIncome,
          studentContext.category,
          selectedCollege
        );
        const deduction = estimateAnnualDeduction(scheme, verifiedAnnualTuition);
        return { scheme, match, deduction };
      })
      .sort((a, b) => Number(b.match.eligible) - Number(a.match.eligible));
  }, [scholarships, studentContext.familyIncome, studentContext.category, selectedCollege, verifiedAnnualTuition]);

  const appliedSchemes = useMemo(
    () => evaluatedSchemes.filter((item) => appliedSchemeIds.includes(item.scheme.id)),
    [evaluatedSchemes, appliedSchemeIds]
  );

  const schemeDeductionTotal = useMemo(() => {
    const raw = appliedSchemes.reduce((sum, item) => sum + item.deduction, 0);
    return Math.min(raw, annualGross);
  }, [appliedSchemes, annualGross]);

  const totalAnnualDeduction = Math.min(annualGross, schemeDeductionTotal + manualScholarshipOffset);
  const annualNet = Math.max(0, annualGross - totalAnnualDeduction);
  const fourYearNet = annualNet * 4;
  const eligibleCount = evaluatedSchemes.filter((e) => e.match.eligible).length;

  function toggleApplyScheme(id: number) {
    setAppliedSchemeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
            Scholarships &amp; Education Cost Planner
          </h1>
          <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
            Synced two-way with your Saved Shortlist, Category, and Family Income — auto-highlights eligible schemes and applies 1-click fee deductions to your 4-year budget.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            openAiDrawer(
              `I am evaluating ${selectedCollege?.short_name || 'engineering colleges'} (verified tuition ${formatRupees(verifiedAnnualTuition)}/yr) with category ${studentContext.category} and family income ${studentContext.familyIncome ? formatRupees(studentContext.familyIncome) : 'not set'}. Which AP/TG/Central scholarships apply and what documents do I need?`
            )
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-[#071830] bg-[#D2B07E]/80 px-3 py-2 text-xs font-semibold text-[#071830] hover:bg-[#C8A26B] dark:border-[#B57E42]/50 dark:bg-[#1B3252]/60 dark:text-[#DFC399]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Ask AI About My Scholarship Eligibility
        </button>
      </div>

      {/* Interactive Education Cost Calculator */}
      <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#B57E42]/65 pb-4 dark:border-[#B57E42]/40">
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-[#071830]" />
            <div>
              <h2 className="text-base font-semibold text-[#071830] dark:text-white">
                Interactive 4-Year Education Cost Calculator
              </h2>
              <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
                Select any Saved Shortlist college to auto-fill verified convener tuition &amp; hostel estimates.
              </p>
            </div>
          </div>

          {savedColleges.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded bg-[#E8F5EE] px-2.5 py-1 text-[11px] font-medium text-[#16794B] dark:bg-emerald-950/50 dark:text-emerald-300">
              <BookmarkCheck className="h-3.5 w-3.5" />
              Synced with {savedColleges.length} Saved College{savedColleges.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {/* Saved Shortlist Quick Switcher */}
        {savedColleges.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#273B56] dark:text-[#E9D4B5]">
              Shortlist Quick-Fill:
            </span>
            {savedColleges.map((c, idx) => {
              const active = c.code === selectedCollegeCode;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => selectInstitution(c.code)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#071830] bg-[#071830] text-white'
                      : 'border-[#B57E42]/65 bg-[#F4E7D3] text-[#071830] hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-[#E9D4B5]'
                  }`}
                >
                  #{idx + 1} {c.short_name} · {formatRupees(c.annual_tuition_fee)}
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="calc-col" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                Select Institution (Verified Convener Tuition Reference)
              </label>
              <select
                id="calc-col"
                value={selectedCollegeCode}
                onChange={(e) => selectInstitution(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
              >
                {savedColleges.length > 0 && (
                  <optgroup label="★ Your Saved Shortlist">
                    {savedColleges.map((c) => (
                      <option key={`saved-${c.code}`} value={c.code}>
                        ★ {c.short_name} ({c.district}) — {formatRupees(c.annual_tuition_fee)}/yr
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="All Verified Institutions">
                  {otherColleges.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.short_name} ({c.district}) — {formatRupees(c.annual_tuition_fee)}/yr
                    </option>
                  ))}
                </optgroup>
              </select>
              {selectedCollege && (
                <p className="mt-1.5 text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
                  <span className="font-semibold text-[#071830] dark:text-white">
                    {selectedCollege.fee_go_number || 'APHERMC Official Fee'}
                  </span>
                  {' · '}Hostel:{' '}
                  {selectedCollege.hostel_available
                    ? formatFeeRange(selectedCollege.hostel_fee_annual, selectedCollege.hostel_fee_min, selectedCollege.hostel_fee_max)
                    : 'No Campus Hostel'}
                  {' · '}Bus:{' '}
                  {selectedCollege.bus_available
                    ? formatFeeRange(selectedCollege.bus_fee_annual, selectedCollege.bus_fee_min, selectedCollege.bus_fee_max)
                    : 'Residential / No Bus'}
                </p>
              )}
            </div>

            {/* Two-way synced Family Income & Category */}
            <div>
              <label htmlFor="calc-income" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                Family Annual Income (₹) — Live Synced
              </label>
              <input
                id="calc-income"
                type="number"
                min={0}
                step={25000}
                placeholder="e.g. 200000"
                value={studentContext.familyIncome ?? ''}
                onChange={(e) =>
                  updateStudentContext({
                    familyIncome: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm font-mono tabular-nums dark:border-[#B57E42]/40 dark:bg-[#071830]"
              />
            </div>

            <div>
              <label htmlFor="calc-category" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                Reservation Category — Live Synced
              </label>
              <select
                id="calc-category"
                value={studentContext.category}
                onChange={(e) => updateStudentContext({ category: e.target.value })}
                className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 flex items-center gap-4 text-sm">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="living-mode"
                  checked={includeHostel}
                  onChange={() => setIncludeHostel(true)}
                />
                Hostel / Residential Student
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="living-mode"
                  checked={!includeHostel}
                  onChange={() => setIncludeHostel(false)}
                />
                Day Scholar (Commuting)
              </label>
            </div>

            {includeHostel ? (
              <div>
                <label htmlFor="calc-hostel" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
                  Hostel &amp; Mess / Year (₹) {selectedCollege?.hostel_fee_annual ? '· Auto-filled' : ''}
                </label>
                <input
                  id="calc-hostel"
                  type="number"
                  min={0}
                  step={2000}
                  value={estHostel}
                  onChange={(e) => setEstHostel(Number(e.target.value) || 0)}
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm font-mono tabular-nums dark:border-[#B57E42]/40 dark:bg-[#071830]"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="calc-trans" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
                  College Bus / Transport / Year (₹){' '}
                  {selectedCollege?.bus_fee_annual
                    ? `· Auto-filled (${formatFeeRange(selectedCollege.bus_fee_annual, selectedCollege.bus_fee_min, selectedCollege.bus_fee_max)})`
                    : selectedCollege && !selectedCollege.bus_available
                      ? '· Residential / No College Bus'
                      : ''}
                </label>
                <input
                  id="calc-trans"
                  type="number"
                  min={0}
                  step={1000}
                  value={estTransport}
                  onChange={(e) => setEstTransport(Number(e.target.value) || 0)}
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm font-mono tabular-nums dark:border-[#B57E42]/40 dark:bg-[#071830]"
                />
              </div>
            )}

            <div>
              <label htmlFor="calc-books" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
                Exam, Books &amp; Lab / Year (₹)
              </label>
              <input
                id="calc-books"
                type="number"
                min={0}
                step={1000}
                value={estBooksMisc}
                onChange={(e) => setEstBooksMisc(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm font-mono tabular-nums dark:border-[#B57E42]/40 dark:bg-[#071830]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="calc-sch" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
                Additional Manual Scholarship / Private Aid Offset / Year (₹)
              </label>
              <input
                id="calc-sch"
                type="number"
                min={0}
                step={5000}
                value={manualScholarshipOffset}
                onChange={(e) => setManualScholarshipOffset(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm font-mono tabular-nums dark:border-[#B57E42]/40 dark:bg-[#071830]"
              />
              <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                Click <strong>Apply to 4-Yr Cost</strong> on any verified scheme below to automatically deduct its benefit here.
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-lg border border-[#B57E42]/65 bg-[#F4E7D3] p-5 flex flex-col justify-between dark:border-[#B57E42]/40 dark:bg-[#071830]">
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-[#071830] dark:text-white">Cost Breakdown</h3>
                {selectedCollege && (
                  <span className="text-[11px] font-medium text-[#273B56] dark:text-[#E9D4B5]">
                    {selectedCollege.short_name}
                  </span>
                )}
              </div>

              <div className="flex justify-between">
                <span className="text-[#273B56] dark:text-[#E9D4B5]">Verified Reference Tuition / yr</span>
                <span className="font-mono font-semibold tabular-nums">{formatRupees(verifiedAnnualTuition)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#273B56] dark:text-[#E9D4B5]">Living &amp; Academic Misc / yr</span>
                <span className="font-mono tabular-nums">{formatRupees(userAnnualLiving)}</span>
              </div>
              <div className="flex justify-between text-[#16794B] dark:text-emerald-400">
                <span>Applied Scholarship Deduction / yr</span>
                <span className="font-mono font-semibold tabular-nums">− {formatRupees(totalAnnualDeduction)}</span>
              </div>

              {appliedSchemes.length > 0 && (
                <div className="rounded-md border border-[#16794B]/30 bg-[#DFC399]/80 p-2.5 space-y-1.5 dark:border-emerald-500/30 dark:bg-[#101F30]">
                  <p className="text-[11px] font-semibold text-[#16794B] dark:text-emerald-400">
                    Active Scheme Deductions:
                  </p>
                  {appliedSchemes.map(({ scheme, deduction }) => (
                    <div key={scheme.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-[#071830] dark:text-[#E9D4B5]">{scheme.name}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-[#16794B] dark:text-emerald-400">
                          −{formatRupees(deduction)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${scheme.name}`}
                          onClick={() => toggleApplyScheme(scheme.id)}
                          className="rounded p-0.5 text-[#273B56] hover:bg-[#E9D4B5] hover:text-[#071830] dark:hover:bg-[#1B3252]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="border-t border-[#B57E42]/65 pt-3 flex justify-between font-semibold dark:border-[#B57E42]/40">
                <span>Estimated Net Out-of-Pocket / yr</span>
                <span className="font-mono tabular-nums text-[#071830] dark:text-white">{formatRupees(annualNet)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-[#071830] dark:text-[#DFC399]">
                <span>Estimated 4-Year Total</span>
                <span className="font-mono tabular-nums">{formatRupees(fourYearNet)}</span>
              </div>
              {studentContext.maxBudget !== null && annualNet > studentContext.maxBudget && (
                <p className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-300">
                  Net annual cost ({formatRupees(annualNet)}) exceeds your global Max Budget ({formatRupees(studentContext.maxBudget)}/yr). Apply eligible scholarships below to lower it.
                </p>
              )}
            </div>
            <p className="mt-4 text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
              Notice: Actual institutional charges and reimbursement approvals are governed by current academic-year AFRC/State G.O. notifications.
            </p>
          </div>
        </div>
      </section>

      {/* Scholarship Directory */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#071830] dark:text-white">
              Verified &amp; Reference Scholarship Schemes
            </h2>
            <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
              {eligibleCount} of {evaluatedSchemes.length} schemes highlighted for Category{' '}
              <strong>{studentContext.category}</strong>
              {studentContext.familyIncome !== null
                ? ` · Family Income ${formatRupees(studentContext.familyIncome)}/yr`
                : ' · Enter Family Income above to filter by income cap'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter scholarships by region"
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
              className="rounded-md border border-[#B57E42]/65 bg-[#DFC399] px-3 py-1.5 text-xs dark:border-[#B57E42]/40 dark:bg-[#101F30]"
            >
              <option value="">All Regions / Scopes</option>
              <option value="Andhra Pradesh">Andhra Pradesh</option>
              <option value="Telangana">Telangana</option>
              <option value="All India">All India (NSP / AICTE)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {evaluatedSchemes.length === 0 ? (
            <div className="col-span-full rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 text-sm text-[#273B56] dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              No scholarships match the selected region filter.
            </div>
          ) : (
            evaluatedSchemes.map(({ scheme: s, match, deduction }) => {
              const isApplied = appliedSchemeIds.includes(s.id);
              const highlightEligible = match.eligible && studentContext.familyIncome !== null;
              return (
                <article
                  key={s.id}
                  className={`rounded-lg border p-5 flex flex-col justify-between transition-colors ${
                    isApplied
                      ? 'border-[#071830] bg-[#F4E7D3] dark:border-[#B57E42] dark:bg-[#1B3252]'
                      : highlightEligible
                        ? 'border-[#16794B]/50 bg-[#F4FBF7] dark:border-emerald-500/40 dark:bg-emerald-950/20'
                        : 'border-[#B57E42]/65 bg-[#DFC399] dark:border-[#B57E42]/40 dark:bg-[#101F30]'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                      <span>
                        {s.provider} · {s.scope}
                      </span>
                      <div className="flex items-center gap-2">
                        {match.eligible ? (
                          <span className="inline-flex items-center gap-1 rounded bg-[#E8F5EE] px-2 py-0.5 text-[11px] font-semibold text-[#16794B] dark:bg-emerald-950/60 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            {studentContext.familyIncome !== null ? 'Eligible' : 'Open Scheme'}
                          </span>
                        ) : (
                          <span className="rounded bg-[#F4E7D3] px-2 py-0.5 text-[11px] font-medium text-[#273B56] dark:bg-[#071830] dark:text-[#E9D4B5]">
                            {match.reason}
                          </span>
                        )}
                        <span className="font-medium text-[#16794B] dark:text-emerald-400">
                          {formatVerificationLabel(s.verification_status)}
                        </span>
                      </div>
                    </div>

                    <h3 className="mt-1.5 text-base font-semibold text-[#071830] dark:text-white">{s.name}</h3>
                    {match.eligible && (
                      <p className="mt-0.5 text-[11px] text-[#16794B] dark:text-emerald-400">
                        {match.reason}
                        {match.stateNote ? ` · Note: ${match.stateNote}` : ''}
                      </p>
                    )}

                    <dl className="mt-3 space-y-2 text-xs">
                      <div>
                        <dt className="font-semibold text-[#071830] dark:text-[#F4E7D3]">Benefit</dt>
                        <dd className="text-[#273B56] dark:text-[#E9D4B5]">{s.benefit_summary}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#071830] dark:text-[#F4E7D3]">Eligibility</dt>
                        <dd className="text-[#273B56] dark:text-[#E9D4B5]">
                          {s.eligibility_summary}{' '}
                          {s.annual_income_limit
                            ? `(Income cap reference: ${formatRupees(s.annual_income_limit)}/yr)`
                            : ''}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#071830] dark:text-[#F4E7D3]">
                          Application Process &amp; Deadline
                        </dt>
                        <dd className="text-[#273B56] dark:text-[#E9D4B5]">
                          {s.application_process} — <strong>{s.deadline_text}</strong>
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#B57E42]/65 pt-3 text-xs dark:border-[#B57E42]/40">
                    <span className="text-[#273B56] dark:text-[#E9D4B5]">
                      Cycle {s.academic_year} · Published {s.published_date}
                    </span>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleApplyScheme(s.id)}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          isApplied
                            ? 'bg-[#071830] text-white hover:bg-[#101F30]'
                            : match.eligible
                              ? 'border border-[#16794B] bg-[#DFC399] text-[#16794B] hover:bg-[#E8F5EE] dark:border-emerald-500/50 dark:bg-[#071830] dark:text-emerald-300'
                              : 'border border-[#B57E42]/65 bg-[#DFC399] text-[#273B56] hover:border-[#071830] hover:text-[#071830] dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-[#E9D4B5]'
                        }`}
                      >
                        {isApplied ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Applied (−{formatRupees(deduction)}/yr)
                          </>
                        ) : (
                          <>
                            <PlusCircle className="h-3.5 w-3.5" />
                            Apply −{formatRupees(deduction)}/yr
                          </>
                        )}
                      </button>

                      {isSafeHttpUrl(s.official_url) && (
                        <a
                          href={s.official_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#071830] hover:underline"
                        >
                          Portal <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
