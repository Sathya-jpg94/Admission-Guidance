import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Flag,
  HelpCircle,
  MessageSquare,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { apiFetch } from '../services/api';
import {
  formatRupees,
  isSafeHttpUrl,
  type CampusLifeInfo,
  type CollegeSummary,
  type PilotFeedbackRating,
} from '../types/portal';

interface CollegeEval {
  college_id: number;
  college_code: string;
  college_name: string;
  short_name: string;
  stream: string;
  location: string;
  institution_type: string;
  accreditation: string;
  branch: string;
  category: string;
  historical_closing_rank: number | null;
  academic_year: string;
  assessment: string;
  annual_tuition_fee: number | null;
  hostel_fee_annual: number | null;
  exam_fee: number | null;
  misc_fee: number | null;
  fee_source: string | null;
  duration_years: number;
  official_url: string;
  portal_check_steps: string[];
  campus_life: CampusLifeInfo;
}

interface EligibilityResponse {
  status: 'Eligible' | 'Potentially eligible' | 'Not eligible' | 'Insufficient information';
  exam_code: string;
  stream: string;
  admission_year: string;
  checks: Array<{ criterion: string; passed: boolean | null; detail: string }>;
  missing_fields: string[];
  college_evaluations: CollegeEval[];
  source_title: string;
  official_url: string;
  explanation: string;
}

const STREAM_PRESETS: Record<
  string,
  {
    label: string;
    defaultExam: string;
    defaultSubj: string;
    defaultBranch: string;
    defaultRank: string;
    exams: Array<{ value: string; label: string }>;
    branches: Array<{ value: string; label: string }>;
  }
> = {
  'Medical – MBBS': {
    label: 'Medical – MBBS',
    defaultExam: 'NEET_UG',
    defaultSubj: 'BiPC',
    defaultBranch: 'MBBS',
    defaultRank: '22000',
    exams: [{ value: 'NEET_UG', label: 'NEET UG (MBBS — MCC & Dr. NTR UHS)' }],
    branches: [{ value: 'MBBS', label: 'MBBS (Medicine & Surgery)' }],
  },
  'Dental – BDS': {
    label: 'Dental – BDS',
    defaultExam: 'NEET_UG',
    defaultSubj: 'BiPC',
    defaultBranch: 'BDS',
    defaultRank: '45000',
    exams: [{ value: 'NEET_UG', label: 'NEET UG (BDS — Dr. NTR UHS Medhas)' }],
    branches: [{ value: 'BDS', label: 'BDS (Dental Surgery)' }],
  },
  Nursing: {
    label: 'Nursing',
    defaultExam: 'AP_EAPCET_BIPC',
    defaultSubj: 'BiPC',
    defaultBranch: 'BSC_NURSING',
    defaultRank: '12000',
    exams: [{ value: 'AP_EAPCET_BIPC', label: 'AP EAPCET BiPC / Dr. NTR UHS Nursing' }],
    branches: [{ value: 'BSC_NURSING', label: 'B.Sc Nursing (4 Years)' }],
  },
  'Allied Health Sciences': {
    label: 'Allied Health Sciences',
    defaultExam: 'AP_EAPCET_BIPC',
    defaultSubj: 'BiPC',
    defaultBranch: 'BPT',
    defaultRank: '15000',
    exams: [{ value: 'AP_EAPCET_BIPC', label: 'AP EAPCET BiPC / Dr. NTR UHS Allied Health' }],
    branches: [{ value: 'BPT', label: 'BPT (Bachelor of Physiotherapy)' }],
  },
  Engineering: {
    label: 'Engineering',
    defaultExam: 'AP_EAPCET',
    defaultSubj: 'MPC',
    defaultBranch: 'CSE',
    defaultRank: '15000',
    exams: [
      { value: 'AP_EAPCET', label: 'AP EAPCET (Andhra Pradesh)' },
      { value: 'TG_EAPCET', label: 'TG EAPCET (Telangana)' },
      { value: 'JEE_MAIN', label: 'JEE Main (NITs / IIITs via JoSAA)' },
      { value: 'JEE_ADVANCED', label: 'JEE Advanced (IITs)' },
    ],
    branches: [
      { value: 'CSE', label: 'CSE' },
      { value: 'CSM', label: 'AI & ML (CSM)' },
      { value: 'CSD', label: 'Data Science (CSD)' },
      { value: 'IT', label: 'IT' },
      { value: 'ECE', label: 'ECE' },
      { value: 'EEE', label: 'EEE' },
      { value: 'MECH', label: 'Mechanical' },
      { value: 'CIVIL', label: 'Civil' },
    ],
  },
  Pharmacy: {
    label: 'Pharmacy',
    defaultExam: 'AP_EAPCET_BIPC',
    defaultSubj: 'BiPC',
    defaultBranch: 'BPHARM',
    defaultRank: '9500',
    exams: [{ value: 'AP_EAPCET_BIPC', label: 'AP EAPCET BiPC (B.Pharm / Pharm.D)' }],
    branches: [{ value: 'BPHARM', label: 'B.Pharm (Pharmacy)' }],
  },
  Agriculture: {
    label: 'Agriculture',
    defaultExam: 'AP_EAPCET_BIPC',
    defaultSubj: 'BiPC',
    defaultBranch: 'BSC_AGRI',
    defaultRank: '4500',
    exams: [{ value: 'AP_EAPCET_BIPC', label: 'AP EAPCET BiPC (ANGRAU Agriculture)' }],
    branches: [{ value: 'BSC_AGRI', label: 'B.Sc (Hons) Agriculture' }],
  },
  Law: {
    label: 'Law',
    defaultExam: 'AP_LAWCET',
    defaultSubj: 'Any 10+2',
    defaultBranch: 'BALLB',
    defaultRank: '1200',
    exams: [
      { value: 'AP_LAWCET', label: 'AP LAWCET (3-Year / 5-Year LL.B)' },
      { value: 'CLAT', label: 'CLAT (National Law Universities)' },
    ],
    branches: [{ value: 'BALLB', label: 'B.A. LL.B (Hons)' }],
  },
  'Arts – BA': {
    label: 'Arts – BA',
    defaultExam: 'AP_OAMDC',
    defaultSubj: 'Any 10+2',
    defaultBranch: 'BA',
    defaultRank: '500',
    exams: [{ value: 'AP_OAMDC', label: 'AP OAMDC (UG Degree Admissions)' }],
    branches: [{ value: 'BA', label: 'B.A (Arts & Humanities)' }],
  },
  'Science – B.Sc': {
    label: 'Science – B.Sc',
    defaultExam: 'AP_OAMDC',
    defaultSubj: 'MPC / BiPC',
    defaultBranch: 'BSC_CS',
    defaultRank: '600',
    exams: [
      { value: 'AP_OAMDC', label: 'AP OAMDC (UG Degree Admissions)' },
      { value: 'CUET_UG', label: 'CUET UG' },
    ],
    branches: [{ value: 'BSC_CS', label: 'B.Sc (Sciences & Computer Science)' }],
  },
  'Commerce – B.Com': {
    label: 'Commerce – B.Com',
    defaultExam: 'AP_OAMDC',
    defaultSubj: 'MEC / CEC',
    defaultBranch: 'BCOM',
    defaultRank: '500',
    exams: [{ value: 'AP_OAMDC', label: 'AP OAMDC (UG Degree Admissions)' }],
    branches: [{ value: 'BCOM', label: 'B.Com (Commerce & Computers)' }],
  },
  'BBA & BCA': {
    label: 'BBA & BCA',
    defaultExam: 'AP_OAMDC',
    defaultSubj: 'Any 10+2',
    defaultBranch: 'BBA',
    defaultRank: '500',
    exams: [
      { value: 'AP_OAMDC', label: 'AP OAMDC (UG Degree Admissions)' },
      { value: 'CUET_UG', label: 'CUET UG' },
    ],
    branches: [
      { value: 'BBA', label: 'BBA (Business Administration)' },
      { value: 'BCA', label: 'BCA (Computer Applications)' },
    ],
  },
};

export function EligibilityCheckerPage() {
  const { academicYear, studentContext, updateStudentContext, openAiDrawer } = usePortal();

  const initialStream = STREAM_PRESETS[studentContext.stream] ? studentContext.stream : 'Engineering';
  const initialPreset = STREAM_PRESETS[initialStream];

  const [selectedStream, setSelectedStream] = useState<string>(initialStream);
  const [examCode, setExamCode] = useState(studentContext.examCode || initialPreset.defaultExam);
  const [rank, setRank] = useState(String(studentContext.rank ?? initialPreset.defaultRank));
  const [interPct, setInterPct] = useState('86');
  const [subjectsStream, setSubjectsStream] = useState(initialPreset.defaultSubj);
  const [branch, setBranch] = useState(initialPreset.defaultBranch);
  const [category, setCategory] = useState(studentContext.category || 'OC');
  const [selectedColleges, setSelectedColleges] = useState<string[]>([]);

  const [collegeOptions, setCollegeOptions] = useState<CollegeSummary[]>([]);
  const [result, setResult] = useState<EligibilityResponse | null>(null);
  const [expandedGuides, setExpandedGuides] = useState<Record<string, boolean>>({});
  const [rowFeedback, setRowFeedback] = useState<Record<string, PilotFeedbackRating>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const preset = STREAM_PRESETS[selectedStream] || STREAM_PRESETS['Engineering'];

  // Live two-way sync whenever user edits Global Student Context Bar
  useEffect(() => {
    if (studentContext.stream && STREAM_PRESETS[studentContext.stream] && studentContext.stream !== selectedStream) {
      const p = STREAM_PRESETS[studentContext.stream];
      setSelectedStream(studentContext.stream);
      setExamCode(studentContext.examCode || p.defaultExam);
      setSubjectsStream(p.defaultSubj);
      setBranch(p.defaultBranch);
    }
  }, [studentContext.stream]);

  useEffect(() => {
    if (studentContext.rank !== null && String(studentContext.rank) !== rank) {
      setRank(String(studentContext.rank));
    }
  }, [studentContext.rank]);

  useEffect(() => {
    if (studentContext.category && studentContext.category !== category) {
      setCategory(studentContext.category);
    }
  }, [studentContext.category]);

  function handleStreamChange(nextStream: string) {
    const p = STREAM_PRESETS[nextStream];
    if (!p) return;
    setSelectedStream(nextStream);
    setExamCode(p.defaultExam);
    setSubjectsStream(p.defaultSubj);
    setBranch(p.defaultBranch);
    setRank(p.defaultRank);
    setSelectedColleges([]);
    setResult(null);
    updateStudentContext({ stream: nextStream, examCode: p.defaultExam, rank: Number(p.defaultRank) || null });
  }

  useEffect(() => {
    apiFetch<{ colleges: CollegeSummary[] }>(`/colleges?exam=${encodeURIComponent(examCode)}`)
      .then((d) => setCollegeOptions(d.colleges || []))
      .catch(() => setCollegeOptions([]));
  }, [examCode]);

  function toggleCollege(code: string) {
    setSelectedColleges((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : prev.length < 5 ? [...prev, code] : prev
    );
  }

  async function runEvaluation(overrides?: { nextRank?: string; nextCategory?: string; nextExam?: string; nextStream?: string; nextBranch?: string }) {
    setError('');
    setSubmitting(true);
    const rVal = overrides?.nextRank ?? rank;
    const catVal = overrides?.nextCategory ?? category;
    const exVal = overrides?.nextExam ?? examCode;
    const stVal = overrides?.nextStream ?? selectedStream;
    const brVal = overrides?.nextBranch ?? branch;
    try {
      const data = await apiFetch<EligibilityResponse>('/eligibility/check', {
        method: 'POST',
        body: JSON.stringify({
          exam_code: exVal,
          stream: stVal,
          entrance_rank: rVal.trim() ? Number(rVal) : null,
          inter_percentage: interPct.trim() ? Number(interPct) : null,
          subjects_stream: subjectsStream,
          preferred_branch: brVal,
          preferred_college_codes: selectedColleges,
          category: catVal || 'OC',
          admission_year: academicYear,
        }),
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate eligibility.');
    } finally {
      setSubmitting(false);
    }
  }

  // Auto-re-evaluate live when rank/category changes in top bar if results are already visible
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => {
      void runEvaluation({
        nextRank: String(studentContext.rank ?? rank),
        nextCategory: studentContext.category || category,
      });
    }, 280);
    return () => clearTimeout(timer);
  }, [studentContext.rank, studentContext.category]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    updateStudentContext({
      stream: selectedStream,
      examCode,
      rank: rank.trim() ? Number(rank) : null,
      category,
    });
    await runEvaluation();
  }

  async function sendRowTelemetry(collegeCode: string, rating: PilotFeedbackRating) {
    setRowFeedback((prev) => ({ ...prev, [collegeCode]: rating }));
    try {
      await apiFetch('/feedback', {
        method: 'POST',
        body: JSON.stringify({
          rating,
          surface: 'eligibility_checker',
          college_code: collegeCode,
          query_text: `${examCode} rank=${rank} cat=${category} branch=${branch}`,
        }),
      });
    } catch {
      // ignore telemetry network error
    }
  }

  const statusMeta = (status: EligibilityResponse['status']) => {
    if (status === 'Eligible') return { color: 'text-[#16794B] dark:text-emerald-400', Icon: CheckCircle2 };
    if (status === 'Potentially eligible') return { color: 'text-[#A15C00] dark:text-amber-300', Icon: AlertTriangle };
    if (status === 'Not eligible') return { color: 'text-[#B42318] dark:text-red-400', Icon: XCircle };
    return { color: 'text-[#273B56] dark:text-[#E9D4B5]', Icon: HelpCircle };
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
          All-Stream Eligibility &amp; Fee Structure Checker
        </h1>
        <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
          Verify eligibility for Medical (NEET UG), Engineering, Pharmacy &amp; Agriculture, Law, Commerce, and Arts &amp; Sciences. Immediately view complete fee structures, direct official college portal links, and step-by-step portal guides.
        </p>
      </div>

      {/* Stream Selector Bar */}
      <div className="flex flex-wrap gap-2 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-2.5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        {Object.entries(STREAM_PRESETS).map(([key, cfg]) => (
          <button
            key={key}
            type="button"
            onClick={() => handleStreamChange(key)}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              selectedStream === key
                ? 'bg-[#071830] text-white'
                : 'bg-[#F4E7D3] text-[#071830] hover:bg-[#CCA36B]/80 hover:text-[#071830] dark:bg-[#071830] dark:text-[#F4E7D3]'
            }`}
          >
            {cfg.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 space-y-4 h-fit dark:border-[#B57E42]/40 dark:bg-[#101F30]"
        >
          <h2 className="text-base font-semibold text-[#071830] dark:text-white">
            {preset.label} — Academic Details
          </h2>

          <div>
            <label htmlFor="el-exam" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
              Entrance Examination
            </label>
            <select
              id="el-exam"
              value={examCode}
              onChange={(e) => {
                setExamCode(e.target.value);
                setSelectedColleges([]);
              }}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              {preset.exams.map((ex) => (
                <option key={ex.value} value={ex.value}>
                  {ex.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="el-rank" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                Entrance Rank
              </label>
              <input
                id="el-rank"
                type="number"
                min={1}
                value={rank}
                onChange={(e) => setRank(e.target.value)}
                placeholder="e.g. 22000"
                className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm font-mono tabular-nums dark:border-[#B57E42]/40 dark:bg-[#071830]"
              />
            </div>
            <div>
              <label htmlFor="el-pct" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                10+2 / Inter %
              </label>
              <input
                id="el-pct"
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={interPct}
                onChange={(e) => setInterPct(e.target.value)}
                placeholder="e.g. 86"
                className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm font-mono tabular-nums dark:border-[#B57E42]/40 dark:bg-[#071830]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="el-stream" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                10+2 Subject Stream
              </label>
              <select
                id="el-stream"
                value={subjectsStream}
                onChange={(e) => setSubjectsStream(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
              >
                <option value="BiPC">BiPC / PCB (Biology)</option>
                <option value="MPC">MPC / PCM (Maths)</option>
                <option value="MEC / CEC">MEC / CEC (Commerce)</option>
                <option value="Any 10+2">HEC / Arts / Any 10+2</option>
              </select>
            </div>
            <div>
              <label htmlFor="el-branch" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                Preferred Program
              </label>
              <select
                id="el-branch"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
              >
                {preset.branches.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="el-cat" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
              Admission Category (Optional)
            </label>
            <select
              id="el-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="OC">OC (General)</option>
              <option value="EWS">EWS</option>
              <option value="BC-A">BC-A</option>
              <option value="BC-B">BC-B</option>
              <option value="BC-D">BC-D</option>
              <option value="SC">SC</option>
              <option value="ST">ST</option>
            </select>
          </div>

          <div>
            <p className="text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
              Specific Colleges (Leave empty to auto-match all eligible {preset.label} colleges)
            </p>
            <div className="mt-2 max-h-36 overflow-y-auto space-y-1.5 rounded-md border border-[#B57E42]/65 p-2.5 dark:border-[#B57E42]/40">
              {collegeOptions.length === 0 ? (
                <p className="text-xs text-[#273B56]">Colleges will be matched automatically.</p>
              ) : (
                collegeOptions.map((c) => (
                  <label key={c.code} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedColleges.includes(c.code)}
                      onChange={() => toggleCollege(c.code)}
                    />
                    <span className="truncate">{c.short_name} ({c.code})</span>
                  </label>
                ))
              )}
            </div>
          </div>

          {error && <p className="text-xs text-[#B42318]" role="alert">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-[#071830] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#101F30] disabled:opacity-60"
          >
            {submitting ? 'Evaluating & Fetching Fees...' : 'Check Eligibility & View Fee Structure'}
          </button>
        </form>

        {/* Result Panel */}
        <div className="lg:col-span-8 space-y-5">
          {!result ? (
            <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-8 text-center dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-base font-semibold text-[#071830] dark:text-white">
                Check Eligibility, Fee Structures &amp; Direct College Portals
              </h2>
              <p className="mt-2 text-sm text-[#273B56] dark:text-[#E9D4B5]">
                Choose your stream above (Medical, Engineering, Pharmacy, Law, Commerce, or Arts &amp; Sciences) and click <strong>Check Eligibility &amp; View Fee Structure</strong> to see deterministic rule checks, complete tuition/hostel fee breakdowns, and direct clickable links to each official college portal.
              </p>
            </div>
          ) : (
            <>
              {/* Step 1: Deterministic Eligibility Verdict */}
              <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
                {(() => {
                  const { color, Icon } = statusMeta(result.status);
                  return (
                    <div className="flex items-start gap-3">
                      <Icon className={`h-6 w-6 shrink-0 mt-0.5 ${color}`} />
                      <div>
                        <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
                          {result.stream} · {result.exam_code.replace(/_/g, ' ')} · Cycle {result.admission_year}
                        </p>
                        <h2 className={`mt-0.5 text-xl font-bold ${color}`}>{result.status}</h2>
                        <p className="mt-2 text-sm text-[#071830] dark:text-[#F4E7D3]">{result.explanation}</p>
                      </div>
                    </div>
                  );
                })()}

                <div className="mt-5 divide-y divide-[#B57E42]/45 border-t border-[#B57E42]/65 dark:divide-[#B57E42]/30 dark:border-[#B57E42]/40">
                  {result.checks.map((chk) => (
                    <div key={chk.criterion} className="flex items-start justify-between gap-4 py-3 text-sm">
                      <div>
                        <p className="font-semibold text-[#071830] dark:text-white">{chk.criterion}</p>
                        <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">{chk.detail}</p>
                      </div>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          chk.passed === true
                            ? 'text-[#16794B] dark:text-emerald-400'
                            : chk.passed === false
                            ? 'text-[#B42318] dark:text-red-400'
                            : 'text-[#A15C00] dark:text-amber-300'
                        }`}
                      >
                        {chk.passed === true ? 'Passed' : chk.passed === false ? 'Not Met' : 'Missing Info'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#B57E42]/65 pt-3 text-xs text-[#273B56] dark:border-[#B57E42]/40 dark:text-[#E9D4B5]">
                  <span>Rule Source: {result.source_title}</span>
                  {isSafeHttpUrl(result.official_url) && (
                    <a
                      href={result.official_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#071830] hover:underline"
                    >
                      Open Counselling Authority Portal <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* Step 2: Matching Colleges — Complete Fee Structure & Direct Official College Portal */}
              {result.college_evaluations.length > 0 && (
                <div className="space-y-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#071830] dark:text-white">
                      Eligible &amp; Matching Colleges — Fee Structure &amp; Direct Official Portals
                    </h3>
                    <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                      Compare annual convener tuition, hostel estimates, exam/misc charges, and estimated full-course tuition, then open each official college portal directly.
                    </p>
                  </div>

                  {result.college_evaluations.map((ce) => {
                    const annualTotal =
                      ce.annual_tuition_fee !== null
                        ? ce.annual_tuition_fee + (ce.exam_fee ?? 0) + (ce.misc_fee ?? 0)
                        : null;
                    const fullCourseTuition =
                      ce.annual_tuition_fee !== null ? Math.round(ce.annual_tuition_fee * ce.duration_years) : null;
                    const isExpanded = Boolean(expandedGuides[ce.college_code]);
                    const aiPrompt = `Give me the direct official link, step-by-step instructions to check ${ce.college_name} portal, complete fee structure for ${ce.branch}, best branch/program recommendation, culturals, fests, sports, NCC, NSS, and classes schedule.`;

                    return (
                      <div
                        key={ce.college_code}
                        className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 space-y-4 dark:border-[#B57E42]/40 dark:bg-[#101F30]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-mono text-[#8C5C27] dark:text-[#DFC399]">
                              {ce.stream} · {ce.college_code} · {ce.institution_type} · {ce.accreditation}
                            </p>
                            <h4 className="mt-0.5 text-base font-bold text-[#071830] dark:text-white">
                              {ce.college_name}
                            </h4>
                            <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                              {ce.location} · Program: <strong>{ce.branch}</strong> ({ce.duration_years} yrs) · {ce.assessment}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {isSafeHttpUrl(ce.official_url) && (
                              <a
                                href={ce.official_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-md bg-[#071830] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#101F30]"
                              >
                                Open Official College Portal <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => openAiDrawer(aiPrompt)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-xs font-semibold text-[#071830] hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-white"
                            >
                              <MessageSquare className="h-3.5 w-3.5 text-[#071830]" /> Ask AI Guide
                            </button>
                          </div>
                        </div>

                        {/* Fee Structure Grid */}
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 border-t border-[#B57E42]/65 pt-3.5 dark:border-[#B57E42]/40">
                          <div className="rounded-md bg-[#F4E7D3] p-3 dark:bg-[#071830]">
                            <p className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">Annual Convener Tuition</p>
                            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#071830] dark:text-white">
                              {formatRupees(ce.annual_tuition_fee)}
                            </p>
                          </div>
                          <div className="rounded-md bg-[#F4E7D3] p-3 dark:bg-[#071830]">
                            <p className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">Hostel &amp; Mess (Est./yr)</p>
                            <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#071830] dark:text-[#F4E7D3]">
                              {formatRupees(ce.hostel_fee_annual)}
                            </p>
                          </div>
                          <div className="rounded-md bg-[#F4E7D3] p-3 dark:bg-[#071830]">
                            <p className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">Exam + Lab / Misc</p>
                            <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#071830] dark:text-[#F4E7D3]">
                              {ce.exam_fee !== null || ce.misc_fee !== null
                                ? formatRupees((ce.exam_fee ?? 0) + (ce.misc_fee ?? 0))
                                : 'Unavailable'}
                            </p>
                          </div>
                          <div className="rounded-md bg-[#D2B07E]/80 p-3 dark:bg-[#B57E42]/25">
                            <p className="text-[11px] text-[#071830] dark:text-[#DFC399]">
                              Est. {ce.duration_years}-Yr Tuition
                            </p>
                            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#071830] dark:text-white">
                              {formatRupees(fullCourseTuition)}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                          <span>
                            1st-Yr Academic Est. (Excl. Hostel):{' '}
                            <strong className="font-mono text-[#071830] dark:text-white">{formatRupees(annualTotal)}</strong>
                            {ce.fee_source ? ` · Source: ${ce.fee_source}` : ''}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="inline-flex items-center gap-1 text-[11px]">
                              <button
                                type="button"
                                onClick={() => sendRowTelemetry(ce.college_code, 'helpful')}
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${
                                  rowFeedback[ce.college_code] === 'helpful'
                                    ? 'border-[#16794B] bg-[#ECFDF3] text-[#16794B]'
                                    : 'border-[#B57E42]/65 hover:bg-[#E9D4B5] dark:border-[#B57E42]/40'
                                }`}
                              >
                                <ThumbsUp className="h-3 w-3" /> Accurate
                              </button>
                              <button
                                type="button"
                                onClick={() => sendRowTelemetry(ce.college_code, 'outdated_cutoff')}
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${
                                  rowFeedback[ce.college_code] === 'outdated_cutoff'
                                    ? 'border-[#A15C00] bg-[#FFF9EB] text-[#A15C00]'
                                    : 'border-[#B57E42]/65 hover:bg-[#E9D4B5] dark:border-[#B57E42]/40'
                                }`}
                              >
                                <Flag className="h-3 w-3" /> Outdated Cutoff
                              </button>
                              <button
                                type="button"
                                onClick={() => sendRowTelemetry(ce.college_code, 'wrong_fee')}
                                className={`rounded border px-1.5 py-0.5 ${
                                  rowFeedback[ce.college_code] === 'wrong_fee'
                                    ? 'border-[#B42318] bg-[#FEF3F2] text-[#B42318]'
                                    : 'border-[#B57E42]/65 hover:bg-[#E9D4B5] dark:border-[#B57E42]/40'
                                }`}
                              >
                                Wrong Fee
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedGuides((prev) => ({
                                  ...prev,
                                  [ce.college_code]: !prev[ce.college_code],
                                }))
                              }
                              className="inline-flex items-center gap-1 font-semibold text-[#071830] hover:underline"
                            >
                              {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                              {isExpanded ? 'Hide Portal Steps & Campus Life' : 'Show Step-by-Step Portal Check & Campus Life'}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="grid grid-cols-1 gap-4 border-t border-[#B57E42]/65 pt-4 md:grid-cols-2 dark:border-[#B57E42]/40">
                            <div>
                              <h5 className="text-xs font-semibold text-[#071830] dark:text-white">
                                Step-by-Step Guide to Checking {ce.short_name} Portal
                              </h5>
                              <ol className="mt-2 list-decimal pl-4 space-y-1.5 text-xs text-[#071830] dark:text-[#E9D4B5]">
                                {ce.portal_check_steps.map((st, idx) => (
                                  <li key={idx}>{st}</li>
                                ))}
                              </ol>
                            </div>
                            <div className="space-y-1.5 text-xs">
                              <h5 className="font-semibold text-[#071830] dark:text-white">
                                Campus Life (Culturals, Fests, Sports, NCC, NSS &amp; Classes)
                              </h5>
                              {(ce.campus_life.culturals_and_fests || ce.campus_life.culturals || ce.campus_life.fests) && (
                                <p>
                                  <strong>Culturals &amp; Fests:</strong>{' '}
                                  {ce.campus_life.culturals_and_fests ||
                                    [ce.campus_life.culturals, ce.campus_life.fests].filter(Boolean).join(' · ')}
                                </p>
                              )}
                              {ce.campus_life.sports && (
                                <p><strong>Sports:</strong> {ce.campus_life.sports}</p>
                              )}
                              {ce.campus_life.ncc && (
                                <p><strong>NCC:</strong> {ce.campus_life.ncc}</p>
                              )}
                              {ce.campus_life.nss && (
                                <p><strong>NSS:</strong> {ce.campus_life.nss}</p>
                              )}
                              {(ce.campus_life.classes_and_academics || ce.campus_life.classes) && (
                                <p>
                                  <strong>Classes &amp; Schedule:</strong>{' '}
                                  {ce.campus_life.classes_and_academics || ce.campus_life.classes}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
