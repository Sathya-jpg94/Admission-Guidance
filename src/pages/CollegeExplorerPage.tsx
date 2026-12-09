import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GitCompare,
  Globe,
  MessageSquare,
  Search,
  X,
} from 'lucide-react';
import { FitBadge } from '../components/ChatCollegeWidgets';
import { usePortal } from '../context/PortalContext';
import { apiFetch } from '../services/api';
import {
  formatFeeRange,
  formatRupees,
  formatVerificationLabel,
  isSafeHttpUrl,
  type CollegeSummary,
} from '../types/portal';

const STREAMS = [
  { id: 'all', label: 'All Streams' },
  { id: 'Engineering', label: 'Engineering' },
  { id: 'Medical – MBBS', label: 'Medical – MBBS' },
  { id: 'Dental – BDS', label: 'Dental – BDS' },
  { id: 'Nursing', label: 'Nursing' },
  { id: 'Allied Health Sciences', label: 'Allied Health Sciences' },
  { id: 'Pharmacy', label: 'Pharmacy' },
  { id: 'Agriculture', label: 'Agriculture' },
  { id: 'Veterinary – BVSc', label: 'Veterinary – BVSc' },
  { id: 'Fisheries – BFSc', label: 'Fisheries – BFSc' },
  { id: 'Architecture & Fine Arts', label: 'Architecture & Fine Arts' },
  { id: 'Polytechnic – Diploma', label: 'Polytechnic – Diploma' },
  { id: 'Law', label: 'Law' },
  { id: 'Arts – BA', label: 'Arts – BA' },
  { id: 'Science – B.Sc', label: 'Science – B.Sc' },
  { id: 'Commerce – B.Com', label: 'Commerce – B.Com' },
  { id: 'BBA & BCA', label: 'BBA & BCA' },
];

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

interface OfficialDirectoryItem {
  stream: string;
  label: string;
  authority: string;
  url: string;
  description: string;
  indexed_count: number;
}

interface DirectoriesResponse {
  state: string;
  total_indexed: number;
  stream_counts: Record<string, number>;
  directories: OfficialDirectoryItem[];
}

interface CollegeDetailData {
  college: CollegeSummary;
  courses: Array<{
    code: string;
    name: string;
    short_name: string;
    duration_years?: number;
    intake: number;
    annual_tuition_fee: number;
  }>;
  cutoffs: Array<{
    id: number;
    course_code: string;
    exam_code: string;
    academic_year: string;
    round: string;
    category: string;
    opening_rank: number;
    closing_rank: number;
  }>;
  fee_structure?: {
    tuition_fee: number;
    hostel_fee: number | null;
    hostel_fee_min?: number | null;
    hostel_fee_max?: number | null;
    bus_fee?: number | null;
    bus_fee_min?: number | null;
    bus_fee_max?: number | null;
    exam_fee: number;
    counselling_fee: number;
    misc_fee: number;
    quota?: string;
    go_number?: string;
    official_source_url?: string;
    verification_date?: string;
    fee_notes?: string;
    source_title: string;
  };
  fee_history?: Array<{
    id: number;
    academic_year: string;
    quota: string;
    tuition_fee: number;
    hostel_fee: number | null;
    bus_fee: number | null;
    go_number: string;
    verification_date: string;
    notes: string;
  }>;
  seat_matrix?: Array<{
    id: number;
    course_code: string;
    academic_year: string;
    sanctioned_intake: number;
    convener_seats: number | null;
    management_seats: number | null;
    current_vacancies: number | null;
  }>;
  approvals?: Array<{
    id: number;
    regulatory_body: string;
    approval_status: string;
    aishe_code: string;
    source_url: string;
  }>;
}

export function CollegeExplorerPage() {
  const {
    compareCodes,
    toggleCompareCode,
    savedCollegeIds,
    toggleSaveCollege,
    studentContext,
    openAiDrawer,
  } = usePortal();
  const [searchParams, setSearchParams] = useSearchParams();

  const [stream, setStream] = useState(() => searchParams.get('stream') || 'all');
  const [stateFilter, setStateFilter] = useState('Andhra Pradesh');
  const [letter, setLetter] = useState('');
  const [q, setQ] = useState('');
  const [location, setLocation] = useState('');
  const [course, setCourse] = useState('');
  const [exam, setExam] = useState('');
  const [accreditation, setAccreditation] = useState('');
  const [maxFee, setMaxFee] = useState('');
  const [category, setCategory] = useState(studentContext.category || 'OC');
  // Strict alphabetical A-Z default as required
  const [sort, setSort] = useState('name_asc');

  useEffect(() => {
    if (studentContext.category && studentContext.category !== category) {
      setCategory(studentContext.category);
    }
  }, [studentContext.category]);

  const [colleges, setColleges] = useState<CollegeSummary[]>([]);
  const [streamCounts, setStreamCounts] = useState<Record<string, number>>({});
  const [directories, setDirectories] = useState<OfficialDirectoryItem[]>([]);
  const [totalIndexed, setTotalIndexed] = useState(0);
  const [showAllDirectories, setShowAllDirectories] = useState(false);

  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<CollegeDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Real-time live web lookup for ANY college (even outside pre-indexed 145 AP colleges)
  const [liveLookupOpen, setLiveLookupOpen] = useState(false);
  const [liveQuery, setLiveQuery] = useState('');
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [liveResult, setLiveResult] = useState<{
    query: string;
    report_markdown: string;
    sources: Array<{ title: string; uri: string }>;
    fetched_at: string;
  } | null>(null);

  async function runLiveCollegeLookup(initialQuery?: string) {
    const queryText = (initialQuery ?? liveQuery).trim();
    if (!queryText) return;
    setLiveQuery(queryText);
    setLiveLookupOpen(true);
    setLiveLoading(true);
    setLiveError('');
    try {
      const data = await apiFetch<{
        query: string;
        report_markdown: string;
        sources: Array<{ title: string; uri: string }>;
        fetched_at: string;
      }>('/colleges/live-lookup', {
        method: 'POST',
        body: JSON.stringify({ query: queryText }),
      });
      setLiveResult(data);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Unable to run live web lookup.');
    } finally {
      setLiveLoading(false);
    }
  }

  function selectStream(nextStream: string) {
    setStream(nextStream);
    setCourse('');
    setExam('');
    setLetter('');
    if (nextStream === 'all') {
      setSearchParams({});
    } else {
      setSearchParams({ stream: nextStream });
    }
  }

  // Load official AP stream directories & live indexed counts
  useEffect(() => {
    const params = new URLSearchParams();
    if (stateFilter && stateFilter !== 'all') params.set('state', stateFilter);
    apiFetch<DirectoriesResponse>(`/directories?${params.toString()}`)
      .then((d) => {
        setDirectories(d.directories || []);
        setStreamCounts(d.stream_counts || {});
        setTotalIndexed(d.total_indexed || 0);
      })
      .catch(() => {
        setDirectories([]);
      });
  }, [stateFilter]);

  // Load filtered & sorted colleges (default: Alphabetical A-Z)
  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      const params = new URLSearchParams();
      if (stateFilter && stateFilter !== 'all') params.set('state', stateFilter);
      if (stream && stream !== 'all') params.set('stream', stream);
      if (letter) params.set('letter', letter);
      if (q.trim()) params.set('q', q.trim());
      if (location) params.set('location', location);
      if (course) params.set('course', course);
      if (exam) params.set('exam', exam);
      if (accreditation) params.set('accreditation', accreditation);
      if (maxFee) params.set('maxFee', maxFee);
      params.set('category', category);
      params.set('sort', sort);

      apiFetch<{ colleges: CollegeSummary[]; stream_counts?: Record<string, number> }>(
        `/colleges?${params.toString()}`
      )
        .then((d) => {
          setColleges(d.colleges || []);
          if (d.stream_counts) setStreamCounts(d.stream_counts);
        })
        .catch(() => setColleges([]))
        .finally(() => setLoading(false));
    }, 120);

    return () => clearTimeout(timer);
  }, [stateFilter, stream, letter, q, location, course, exam, accreditation, maxFee, category, sort]);

  async function openDetail(id: number) {
    setDetailLoading(true);
    try {
      const data = await apiFetch<CollegeDetailData>(`/colleges/${id}`);
      setDetail(data);
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }

  function buildAskAiPrompt(col: CollegeSummary): string {
    return `Give me a complete guide to ${col.name} (${col.code}) for rank ${studentContext.rank || 15000} (${studentContext.category}): official portal link, step-by-step instructions to check fees & seat matrix on the portal, fee structure, best branch/program recommendation, culturals, fests, sports, NCC, NSS, and classes schedule.`;
  }

  function buildAskAiLink(col: CollegeSummary): string {
    return `/assistant?q=${encodeURIComponent(buildAskAiPrompt(col))}`;
  }

  const activeDirectory =
    stream !== 'all'
      ? directories.find((d) => d.stream.toLowerCase() === stream.toLowerCase()) ||
        directories.find((d) => d.stream.toLowerCase().includes(stream.toLowerCase()))
      : null;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Header + State Scope Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
            Andhra Pradesh Stream-Wise College Directory (A–Z)
          </h1>
          <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
            All institutions listed alphabetically (A–Z) across 16 academic streams with real APHERMC annual tuition, hostel &amp; bus fee structures, direct official portals, step-by-step portal guides, and campus life.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="State scope"
            className="inline-flex rounded-md border border-[#B57E42]/65 bg-[#DFC399] p-0.5 dark:border-[#B57E42]/40 dark:bg-[#101F30]"
          >
            <button
              type="button"
              onClick={() => setStateFilter('Andhra Pradesh')}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                stateFilter === 'Andhra Pradesh'
                  ? 'bg-[#071830] text-white'
                  : 'text-[#273B56] hover:text-[#071830] dark:text-[#E9D4B5]'
              }`}
            >
              Andhra Pradesh
            </button>
            <button
              type="button"
              onClick={() => setStateFilter('all')}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                stateFilter === 'all'
                  ? 'bg-[#071830] text-white'
                  : 'text-[#273B56] hover:text-[#071830] dark:text-[#E9D4B5]'
              }`}
            >
              All States (AP + TS)
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setLiveLookupOpen(true);
              if (q.trim() && !liveQuery) setLiveQuery(q.trim());
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#B57E42] bg-[#D2B07E]/70 px-3 py-2 text-xs font-semibold text-[#8C5C27] hover:bg-[#CCA36B] dark:bg-[#B57E42]/20 dark:text-[#DFC399] whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" />
            Live Web Lookup (Any College)
          </button>

          {compareCodes.length > 0 && (
            <Link
              to="/compare"
              className="inline-flex items-center gap-2 rounded-md bg-[#071830] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#101F30] whitespace-nowrap"
            >
              <GitCompare className="h-4 w-4" />
              Compare ({compareCodes.length}/4)
            </Link>
          )}
        </div>
      </div>

      {/* All 12 Academic Stream Tabs with Live Indexed College Counts */}
      <div
        role="tablist"
        aria-label="Filter colleges by academic stream"
        className="flex flex-wrap gap-1.5 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-2.5 dark:border-[#B57E42]/40 dark:bg-[#101F30]"
      >
        {STREAMS.map((s) => {
          const active = stream === s.id;
          const count = s.id === 'all' ? totalIndexed : streamCounts[s.id] ?? 0;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectStream(s.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#071830] text-white'
                  : 'bg-[#F4E7D3] text-[#071830] hover:bg-[#CCA36B]/80 hover:text-[#071830] dark:bg-[#071830] dark:text-[#F4E7D3] dark:hover:bg-[#1B3252]'
              }`}
            >
              <span>{s.label}</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  active ? 'text-[#E9D4B5]' : 'text-[#273B56] dark:text-[#E9D4B5]'
                }`}
              >
                ({count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Official AP Government Directories Banner & Expandable All-15 Portals Roster */}
      <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[#8C5C27]" />
            <div className="min-w-0">
              {activeDirectory ? (
                <>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-semibold text-[#071830] dark:text-white">
                      Official {activeDirectory.stream} Directory: {activeDirectory.label}
                    </span>
                    <span className="font-mono text-[#8C5C27] dark:text-[#DFC399]">
                      · {activeDirectory.indexed_count} colleges indexed A–Z below
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                    {activeDirectory.description}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xs font-semibold text-[#071830] dark:text-white">
                    Official Andhra Pradesh Government College Directories (All 15 Portals)
                  </p>
                  <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                    {totalIndexed} colleges indexed A–Z with direct college portals below. Open any official APSCHE, Dr. NTR UHS, OAMDC, UGC, or AISHE portal for full state-wide affiliated institution rosters.
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeDirectory && isSafeHttpUrl(activeDirectory.url) && (
              <a
                href={activeDirectory.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#071830] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#101F30] whitespace-nowrap"
              >
                Open Official {activeDirectory.stream} Portal <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setShowAllDirectories((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-1.5 text-xs font-semibold text-[#071830] hover:border-[#071830] hover:text-[#071830] dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-white whitespace-nowrap"
            >
              {showAllDirectories ? 'Hide' : 'View'} All 15 Official Directories
              {showAllDirectories ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {showAllDirectories && directories.length > 0 && (
          <div className="border-t border-[#B57E42]/65 overflow-x-auto dark:border-[#B57E42]/40">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F4E7D3] text-[#273B56] dark:bg-[#071830] dark:text-[#E9D4B5]">
                <tr>
                  <th className="px-4 py-2 font-semibold">Stream / Category</th>
                  <th className="px-4 py-2 font-semibold text-right">Indexed A–Z</th>
                  <th className="px-4 py-2 font-semibold">Official Government Directory</th>
                  <th className="px-4 py-2 font-semibold text-right">Direct Link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
                {directories.map((dir) => {
                  const isFilterableStream = STREAMS.some((s) => s.id === dir.stream);
                  return (
                    <tr key={`${dir.stream}-${dir.label}`} className="hover:bg-[#E9D4B5]/60 dark:hover:bg-[#1B3252]/40">
                      <td className="px-4 py-2 font-semibold text-[#071830] dark:text-white">
                        {isFilterableStream ? (
                          <button
                            type="button"
                            onClick={() => {
                              selectStream(dir.stream);
                              setShowAllDirectories(false);
                            }}
                            className="text-left hover:text-[#071830] hover:underline"
                          >
                            {dir.stream}
                          </button>
                        ) : (
                          dir.stream
                        )}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-[#8C5C27] dark:text-[#DFC399]">
                        {dir.indexed_count}
                      </td>
                      <td className="px-4 py-2 text-[#071830] dark:text-[#E9D4B5]">
                        <span className="font-medium">{dir.label}</span>
                        <span className="text-[#273B56] dark:text-[#E9D4B5]"> · {dir.authority}</span>
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        {isSafeHttpUrl(dir.url) && (
                          <a
                            href={dir.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#071830] hover:underline"
                          >
                            Open Directory <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-4 space-y-3 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="ce-search" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
              Search College or Code
            </label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#273B56]" />
              <input
                id="ce-search"
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="e.g. Andhra Medical, AIIMS, AUCE, Guntur"
                className="w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] pl-8 pr-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ce-loc" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
              District / City
            </label>
            <select
              id="ce-loc"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="">All Districts / Cities</option>
              <option value="Anantapur">Anantapur</option>
              <option value="Bhimavaram">Bhimavaram / West Godavari</option>
              <option value="Chittoor">Chittoor / Madanapalle</option>
              <option value="Eluru">Eluru</option>
              <option value="Guntur">Guntur / Mangalagiri / Tenali</option>
              <option value="Kadapa">Kadapa / YSR</option>
              <option value="Kakinada">Kakinada / Surampalem</option>
              <option value="Kurnool">Kurnool / Nandyal</option>
              <option value="Nellore">Nellore</option>
              <option value="Ongole">Ongole / Prakasam</option>
              <option value="Rajahmundry">Rajahmundry / East Godavari</option>
              <option value="Srikakulam">Srikakulam</option>
              <option value="Tirupati">Tirupati</option>
              <option value="Vijayawada">Vijayawada / NTR / Krishna</option>
              <option value="Visakhapatnam">Visakhapatnam</option>
              <option value="Vizianagaram">Vizianagaram</option>
              <option value="Hyderabad">Hyderabad (Telangana)</option>
            </select>
          </div>

          <div>
            <label htmlFor="ce-course" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
              Program / Branch
            </label>
            <select
              id="ce-course"
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="">All Programs / Branches</option>
              <optgroup label="Medical, Dental, Nursing & Allied">
                <option value="MBBS">MBBS</option>
                <option value="BDS">BDS (Dental)</option>
                <option value="BSC_NURSING">B.Sc Nursing</option>
                <option value="BPT">BPT (Physiotherapy / Allied Health)</option>
              </optgroup>
              <optgroup label="Engineering">
                <option value="CSE">CSE</option>
                <option value="CSM">AI &amp; ML (CSM)</option>
                <option value="CSD">Data Science (CSD)</option>
                <option value="IT">Information Technology (IT)</option>
                <option value="ECE">ECE</option>
                <option value="EEE">EEE</option>
                <option value="MECH">Mechanical</option>
                <option value="CIVIL">Civil</option>
              </optgroup>
              <optgroup label="Pharmacy, Agriculture, Vet, Fisheries & Arch">
                <option value="BPHARM">B.Pharm (Pharmacy)</option>
                <option value="BSC_AGRI">B.Sc (Hons) Agriculture</option>
                <option value="BSC_HORT">B.Sc (Hons) Horticulture</option>
                <option value="BVSC">B.V.Sc &amp; A.H. (Veterinary)</option>
                <option value="BFSC">B.F.Sc (Fisheries Science)</option>
                <option value="BARCH">B.Arch (Architecture)</option>
                <option value="BALLB">BA LL.B (Hons) / LL.B</option>
              </optgroup>
              <optgroup label="Polytechnic Diploma (AP POLYCET)">
                <option value="DIPLOMA_CSE">Diploma in Computer Engg</option>
                <option value="DIPLOMA_ECE">Diploma in ECE</option>
                <option value="DIPLOMA_MECH">Diploma in Mechanical</option>
              </optgroup>
              <optgroup label="Arts, Science, Commerce, BBA & BCA">
                <option value="BA">B.A (Arts &amp; Humanities)</option>
                <option value="BSC_CS">B.Sc (Sciences &amp; CS)</option>
                <option value="BCOM">B.Com (Commerce)</option>
                <option value="BBA">BBA (Business Administration)</option>
                <option value="BCA">BCA (Computer Applications)</option>
              </optgroup>
            </select>
          </div>

          <div>
            <label htmlFor="ce-exam" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
              Entrance Examination
            </label>
            <select
              id="ce-exam"
              value={exam}
              onChange={(e) => setExam(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="">All Exams</option>
              <option value="AP_EAPCET">AP EAPCET (Engineering)</option>
              <option value="AP_EAPCET_BIPC">AP EAPCET BiPC (Pharmacy / Agri / Vet / Nursing)</option>
              <option value="NEET_UG">NEET UG (MBBS / BDS)</option>
              <option value="AP_POLYCET">AP POLYCET (Polytechnic Diploma)</option>
              <option value="AP_LAWCET">AP LAWCET (Law)</option>
              <option value="CLAT">CLAT (National Law Universities)</option>
              <option value="AP_OAMDC">AP OAMDC (BA / B.Sc / B.Com / BBA / BCA)</option>
              <option value="JEE_MAIN">JEE Main (NITs / IIITs / SPA)</option>
              <option value="JEE_ADVANCED">JEE Advanced (IIT Tirupati / IIPE)</option>
              <option value="NATA">NATA (B.Arch)</option>
              <option value="TG_EAPCET">TG EAPCET (Telangana)</option>
            </select>
          </div>

          <div>
            <label htmlFor="ce-fee" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
              Max Annual Tuition
            </label>
            <select
              id="ce-fee"
              value={maxFee}
              onChange={(e) => setMaxFee(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="">Any Fee</option>
              <option value="25000">Up to ₹25,000 (Govt Medical / Degree)</option>
              <option value="50000">Up to ₹50,000</option>
              <option value="100000">Up to ₹1,00,000</option>
              <option value="250000">Up to ₹2,50,000</option>
            </select>
          </div>

          <div>
            <label htmlFor="ce-acc" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
              Accreditation / Regulator
            </label>
            <select
              id="ce-acc"
              value={accreditation}
              onChange={(e) => setAccreditation(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="">Any Accreditation</option>
              <option value="Autonomous">UGC Autonomous</option>
              <option value="NMC">NMC Approved (Medical)</option>
              <option value="DCI">DCI Approved (Dental)</option>
              <option value="INC">INC Approved (Nursing)</option>
              <option value="PCI">PCI Approved (Pharmacy)</option>
              <option value="BCI">BCI Approved (Law)</option>
              <option value="ICAR">ICAR Accredited (Agriculture)</option>
              <option value="A++">NAAC A++</option>
              <option value="A+">NAAC A+</option>
              <option value="NBA">NBA Accredited</option>
            </select>
          </div>

          <div>
            <label htmlFor="ce-cat" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
              Cutoff Category
            </label>
            <select
              id="ce-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="OC">OC</option>
              <option value="EWS">EWS</option>
              <option value="BC-A">BC-A</option>
              <option value="BC-B">BC-B</option>
              <option value="BC-D">BC-D</option>
              <option value="SC">SC</option>
              <option value="ST">ST</option>
            </select>
          </div>

          <div>
            <label htmlFor="ce-sort" className="block text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">
              Sort Order
            </label>
            <select
              id="ce-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="name_asc">Institution Name (A–Z Default)</option>
              <option value="cutoff_asc">Closing Rank (Low to High)</option>
              <option value="fee_asc">Annual Tuition (Low to High)</option>
              <option value="fee_desc">Annual Tuition (High to Low)</option>
            </select>
          </div>
        </div>

        {/* A–Z Alphabetical Quick-Jump Bar */}
        <div className="flex flex-wrap items-center gap-1 border-t border-[#B57E42]/65 pt-3 dark:border-[#B57E42]/40">
          <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#273B56] dark:text-[#E9D4B5]">
            A–Z Jump:
          </span>
          <button
            type="button"
            onClick={() => setLetter('')}
            className={`rounded px-2 py-0.5 text-xs font-semibold transition-colors ${
              letter === ''
                ? 'bg-[#071830] text-white'
                : 'bg-[#F4E7D3] text-[#273B56] hover:text-[#071830] dark:bg-[#071830] dark:text-[#E9D4B5]'
            }`}
          >
            All
          </button>
          {ALPHABET.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setLetter(letter === ch ? '' : ch)}
              className={`rounded px-1.5 py-0.5 font-mono text-xs font-medium transition-colors ${
                letter === ch
                  ? 'bg-[#071830] text-white'
                  : 'text-[#273B56] hover:bg-[#CCA36B]/80 hover:text-[#071830] dark:text-[#E9D4B5] dark:hover:bg-[#1B3252]'
              }`}
            >
              {ch}
            </button>
          ))}
        </div>
      </div>

      {/* Results Table — Zero Horizontal Clipping (4 clean fixed-proportion columns on desktop, cards on mobile) */}
      <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] overflow-hidden dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B57E42]/65 px-4 py-3 text-xs text-[#273B56] dark:border-[#B57E42]/40 dark:text-[#E9D4B5]">
          <span className="font-mono font-semibold text-[#071830] dark:text-white tabular-nums">
            {colleges.length} institution(s) {stream !== 'all' ? `in ${stream}` : 'across all 16 streams'}
            {letter ? ` · Starting with "${letter}"` : ''} · Sorted {sort === 'name_asc' ? 'A–Z' : sort.replace('_', ' ')}
          </span>
          <span>Click any college name for fee breakdown, step-by-step portal guide, and campus life</span>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-[#273B56]">Loading institutional records...</div>
        ) : colleges.length === 0 ? (
          <div className="p-8 text-center space-y-3 text-sm text-[#273B56] dark:text-[#E9D4B5]">
            <p>
              No pre-indexed institutions match your current filter selection. Clear a filter or look up any institution in real time on the live web.
            </p>
            {q.trim() && (
              <button
                type="button"
                onClick={() => runLiveCollegeLookup(q.trim())}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#071830] px-4 py-2 text-xs font-semibold text-white hover:bg-[#101F30]"
              >
                <Globe className="h-3.5 w-3.5" />
                Search &ldquo;{q.trim()}&rdquo; Live on Web (Fees, Official Portal &amp; Guide)
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table — table-fixed with explicit widths guarantees zero right-edge clipping */}
            <div className="hidden md:block">
              <table className="w-full table-fixed text-left text-sm">
                <thead className="border-b border-[#B57E42]/65 bg-[#F4E7D3] text-xs font-semibold text-[#273B56] dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-[#E9D4B5]">
                  <tr>
                    <th className="w-[42%] px-4 py-3">Institution &amp; Stream (A–Z)</th>
                    <th className="w-[17%] px-3 py-3">Location</th>
                    <th className="w-[20%] px-3 py-3 text-right">Fee &amp; Closing Rank ({category})</th>
                    <th className="w-[21%] px-4 py-3 text-right">Official Portal &amp; Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
                  {colleges.map((col) => {
                    const isCompared = compareCodes.includes(col.code);
                    const isSaved = savedCollegeIds.includes(col.id);
                    return (
                      <tr key={col.id} className="align-top hover:bg-[#E9D4B5]/70 dark:hover:bg-[#1B3252]/70">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => openDetail(col.id)}
                            className="text-left font-semibold leading-snug text-[#071830] hover:text-[#071830] hover:underline dark:text-white"
                          >
                            {col.name}
                          </button>
                          <div className="mt-1 text-xs leading-relaxed text-[#273B56] dark:text-[#E9D4B5]">
                            <span className="font-semibold text-[#8C5C27] dark:text-[#DFC399]">{col.stream}</span>
                            {' · '}
                            <span className="font-mono">{col.code}</span>
                            {' · '}
                            {col.institution_type}
                            {' · '}
                            {col.accreditation}
                          </div>
                        </td>

                        <td className="px-3 py-3 text-xs leading-snug text-[#273B56] dark:text-[#E9D4B5]">
                          <div className="font-medium text-[#071830] dark:text-[#F4E7D3]">{col.location}</div>
                          <div>{col.state}</div>
                        </td>

                        <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                          <div className="font-semibold text-[#071830] dark:text-white" title={col.fee_go_number || 'APHERMC / Statutory Tuition Fee'}>
                            Tuition: {formatRupees(col.annual_tuition_fee)}/yr
                          </div>
                          <div className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
                            Hostel: {col.hostel_available ? formatFeeRange(col.hostel_fee_annual, col.hostel_fee_min, col.hostel_fee_max) : 'No Campus Hostel'}
                          </div>
                          <div className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
                            Bus: {col.bus_available ? formatFeeRange(col.bus_fee_annual, col.bus_fee_min, col.bus_fee_max) : 'Residential / N/A'}
                          </div>
                          <div className="mt-1 text-[11px] text-[#071830] dark:text-[#DFC399]">
                            Rank: {col.closing_rank ? col.closing_rank.toLocaleString('en-IN') : 'Merit / N/A'} ({col.cutoff_branch || 'Primary'})
                          </div>
                          <div className="mt-1 flex justify-end">
                            <FitBadge closingRank={col.closing_rank} userRank={studentContext.rank} />
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-col items-end gap-2">
                            {isSafeHttpUrl(col.official_url) ? (
                              <a
                                href={col.official_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#071830] hover:underline"
                              >
                                Official Portal <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                              </a>
                            ) : (
                              <span className="text-xs text-[#273B56]">Portal Unavailable</span>
                            )}

                            <div className="flex flex-wrap justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openAiDrawer(buildAskAiPrompt(col))}
                                title="Open live AI Co-Pilot drawer pre-loaded with portal steps, fees, best branch & campus life"
                                className="inline-flex items-center gap-1 rounded border border-[#B57E42]/65 px-2 py-1 text-[11px] font-medium text-[#071830] hover:border-[#071830] dark:border-[#B57E42]/40 dark:text-[#DFC399]"
                              >
                                <MessageSquare className="h-3 w-3" />
                                Guide
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleSaveCollege(col.id)}
                                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                                  isSaved
                                    ? 'border-[#071830] bg-[#D2B07E]/80 text-[#071830] dark:bg-[#B57E42]/35 dark:text-[#DFC399]'
                                    : 'border-[#B57E42]/65 text-[#273B56] hover:border-[#071830] dark:border-[#B57E42]/40 dark:text-[#E9D4B5]'
                                }`}
                              >
                                <Bookmark className="h-3 w-3" />
                                {isSaved ? 'Saved' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleCompareCode(col.code)}
                                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                                  isCompared
                                    ? 'border-[#071830] bg-[#071830] text-white'
                                    : 'border-[#B57E42]/65 text-[#273B56] hover:border-[#071830] dark:border-[#B57E42]/40 dark:text-[#E9D4B5]'
                                }`}
                              >
                                <GitCompare className="h-3 w-3" />
                                {isCompared ? 'Added' : 'Compare'}
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="divide-y divide-[#B57E42]/45 md:hidden dark:divide-[#B57E42]/30">
              {colleges.map((col) => {
                const isCompared = compareCodes.includes(col.code);
                const isSaved = savedCollegeIds.includes(col.id);
                return (
                  <div key={col.id} className="p-4 space-y-2.5">
                    <div>
                      <button
                        type="button"
                        onClick={() => openDetail(col.id)}
                        className="text-left text-sm font-semibold text-[#071830] hover:text-[#071830] hover:underline dark:text-white"
                      >
                        {col.name}
                      </button>
                      <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                        <span className="font-semibold text-[#8C5C27] dark:text-[#DFC399]">{col.stream}</span>
                        {' · '}
                        {col.location}, {col.state} · {col.code}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                      <span className="font-semibold text-[#071830] dark:text-white">
                        Tuition: {formatRupees(col.annual_tuition_fee)}/yr
                      </span>
                      <span className="text-[#273B56] dark:text-[#E9D4B5]">
                        Hostel: {col.hostel_available ? formatFeeRange(col.hostel_fee_annual, col.hostel_fee_min, col.hostel_fee_max) : 'No Hostel'}
                      </span>
                      <span className="text-[#273B56] dark:text-[#E9D4B5]">
                        Bus: {col.bus_available ? formatFeeRange(col.bus_fee_annual, col.bus_fee_min, col.bus_fee_max) : 'Residential / N/A'}
                      </span>
                      <span className="text-[#273B56] dark:text-[#E9D4B5]">
                        Rank ({category}): {col.closing_rank ? col.closing_rank.toLocaleString('en-IN') : 'Merit'}
                      </span>
                      <FitBadge closingRank={col.closing_rank} userRank={studentContext.rank} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {isSafeHttpUrl(col.official_url) && (
                        <a
                          href={col.official_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded bg-[#071830] px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Official Portal <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openAiDrawer(buildAskAiPrompt(col))}
                        className="inline-flex items-center gap-1 rounded border border-[#B57E42]/65 px-2.5 py-1 text-xs font-medium text-[#071830] dark:border-[#B57E42]/40"
                      >
                        <MessageSquare className="h-3 w-3" /> Guide
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSaveCollege(col.id)}
                        className="inline-flex items-center gap-1 rounded border border-[#B57E42]/65 px-2.5 py-1 text-xs font-medium text-[#273B56] dark:border-[#B57E42]/40 dark:text-[#E9D4B5]"
                      >
                        <Bookmark className="h-3 w-3" /> {isSaved ? 'Saved' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCompareCode(col.code)}
                        className="inline-flex items-center gap-1 rounded border border-[#B57E42]/65 px-2.5 py-1 text-xs font-medium text-[#273B56] dark:border-[#B57E42]/40 dark:text-[#E9D4B5]"
                      >
                        <GitCompare className="h-3 w-3" /> {isCompared ? 'Added' : 'Compare'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* College Detail Drawer — Fees, Direct Official Portal, Step-by-Step Guide & Campus Life */}
      {(detail || detailLoading) && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50"
          role="dialog"
          aria-modal="true"
          aria-label="College details"
        >
          <div className="flex h-full w-full max-w-2xl flex-col bg-[#DFC399] p-6 shadow-xl overflow-y-auto dark:bg-[#101F30]">
            {detailLoading || !detail ? (
              <p className="text-sm text-[#273B56]">Loading institutional details...</p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-[#B57E42]/65 pb-4 dark:border-[#B57E42]/40">
                  <div>
                    <p className="text-xs font-mono text-[#8C5C27] dark:text-[#DFC399]">
                      {detail.college.stream} · {detail.college.code} · {detail.college.institution_type}
                    </p>
                    <h2 className="mt-1 text-lg font-bold text-[#071830] dark:text-white">
                      {detail.college.name}
                    </h2>
                    <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                      {detail.college.location}, {detail.college.state} · Est. {detail.college.established_year || 'Unavailable'} · {detail.college.accreditation} · {formatVerificationLabel(detail.college.verification_status)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetail(null)}
                    aria-label="Close details"
                    className="rounded-md p-1.5 text-[#273B56] hover:bg-[#E9D4B5] dark:text-[#E9D4B5]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="mt-5 space-y-5 text-sm">
                  {/* Direct Official Portal Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#071830]/30 bg-[#D2B07E]/80 p-3.5 dark:border-[#071830]/40 dark:bg-[#B57E42]/25">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#071830] dark:text-white">Direct Official College Portal</p>
                      <p className="truncate text-xs font-mono text-[#273B56] dark:text-[#E9D4B5]">
                        {detail.college.official_url}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isSafeHttpUrl(detail.college.official_url) && (
                        <a
                          href={detail.college.official_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#071830] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#101F30]"
                        >
                          Open Official Portal <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <Link
                        to={buildAskAiLink(detail.college)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#071830] bg-[#DFC399] px-3 py-2 text-xs font-semibold text-[#071830] hover:bg-[#E9D4B5] dark:border-[#B57E42] dark:bg-[#071830] dark:text-white"
                      >
                        <MessageSquare className="h-3.5 w-3.5" /> Ask AI Guide
                      </Link>
                    </div>
                  </div>

                  {/* Real APHERMC / Official Fee Structure Summary (Tuition + Hostel + Bus) */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-[#071830] dark:text-white">
                        Official Annual Fee Structure (2025–26 · {detail.fee_structure?.quota || detail.college.fee_quota || 'Convener Quota'})
                      </h3>
                      {(detail.fee_structure?.official_source_url || detail.college.fee_source_url) &&
                        isSafeHttpUrl(detail.fee_structure?.official_source_url || detail.college.fee_source_url) && (
                          <a
                            href={detail.fee_structure?.official_source_url || detail.college.fee_source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8C5C27] hover:underline dark:text-[#DFC399]"
                          >
                            Verify Official G.O. <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] p-3 dark:border-[#B57E42]/40 dark:bg-[#071830]">
                        <p className="text-[11px] font-medium text-[#273B56] dark:text-[#E9D4B5]">Annual Tuition Fee (EAPCET / GO)</p>
                        <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#071830] dark:text-white">
                          {formatRupees(detail.fee_structure?.tuition_fee ?? detail.college.annual_tuition_fee)}/yr
                        </p>
                        <p className="mt-1 text-[10px] text-[#273B56] dark:text-[#E9D4B5]">
                          {detail.fee_structure?.go_number || detail.college.fee_go_number || 'APHERMC / Statutory Order'}
                        </p>
                      </div>

                      <div className="rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] p-3 dark:border-[#B57E42]/40 dark:bg-[#071830]">
                        <p className="text-[11px] font-medium text-[#273B56] dark:text-[#E9D4B5]">Hostel &amp; Mess Fee (Annual)</p>
                        <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#071830] dark:text-white">
                          {detail.college.hostel_available
                            ? formatFeeRange(
                                detail.fee_structure?.hostel_fee ?? detail.college.hostel_fee_annual,
                                detail.fee_structure?.hostel_fee_min ?? detail.college.hostel_fee_min,
                                detail.fee_structure?.hostel_fee_max ?? detail.college.hostel_fee_max
                              )
                            : 'No Campus Hostel'}
                        </p>
                        <p className="mt-1 text-[10px] text-[#273B56] dark:text-[#E9D4B5]">
                          {detail.college.hostel_available ? 'Non-AC to AC sharing slab · Separate from tuition' : 'Day-scholar campus'}
                        </p>
                      </div>

                      <div className="rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] p-3 dark:border-[#B57E42]/40 dark:bg-[#071830]">
                        <p className="text-[11px] font-medium text-[#273B56] dark:text-[#E9D4B5]">College Bus / Transport Fee</p>
                        <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#071830] dark:text-white">
                          {detail.college.bus_available
                            ? formatFeeRange(
                                detail.fee_structure?.bus_fee ?? detail.college.bus_fee_annual,
                                detail.fee_structure?.bus_fee_min ?? detail.college.bus_fee_min,
                                detail.fee_structure?.bus_fee_max ?? detail.college.bus_fee_max
                              )
                            : 'Residential / No Bus'}
                        </p>
                        <p className="mt-1 text-[10px] text-[#273B56] dark:text-[#E9D4B5]">
                          {detail.college.bus_available ? 'Distance-based route slab · Separate from tuition' : 'Campus does not run day-scholar buses'}
                        </p>
                      </div>
                    </div>

                    {(detail.fee_structure?.fee_notes || detail.college.fee_verified_date) && (
                      <p className="text-[11px] leading-relaxed text-[#273B56] dark:text-[#E9D4B5]">
                        {detail.fee_structure?.fee_notes}{' '}
                        {detail.college.fee_verified_date ? `· Verified: ${detail.college.fee_verified_date}` : ''}
                      </p>
                    )}

                    {/* Historical Fee & Multi-Quota Table */}
                    {detail.fee_history && detail.fee_history.length > 1 && (
                      <div className="overflow-x-auto rounded border border-[#B57E42]/65 dark:border-[#B57E42]/40">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#F4E7D3] dark:bg-[#071830]">
                            <tr>
                              <th className="px-3 py-1.5">Year</th>
                              <th className="px-3 py-1.5">Quota / Track</th>
                              <th className="px-3 py-1.5 text-right">Tuition</th>
                              <th className="px-3 py-1.5">G.O. / Reference</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
                            {detail.fee_history.map((fh) => (
                              <tr key={fh.id}>
                                <td className="px-3 py-1.5 font-mono">{fh.academic_year}</td>
                                <td className="px-3 py-1.5">{fh.quota}</td>
                                <td className="px-3 py-1.5 text-right font-mono font-semibold tabular-nums">
                                  {formatRupees(fh.tuition_fee)}
                                </td>
                                <td className="px-3 py-1.5 text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
                                  {fh.go_number}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Step-by-Step Portal Checking Instructions */}
                  {detail.college.portal_check_steps && detail.college.portal_check_steps.length > 0 && (
                    <div className="rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] p-4 dark:border-[#B57E42]/40 dark:bg-[#071830]">
                      <h3 className="text-xs font-semibold text-[#071830] dark:text-white">
                        Step-by-Step Guide: How to Check {detail.college.short_name} Portal
                      </h3>
                      <ol className="mt-2.5 list-decimal pl-5 space-y-1.5 text-xs leading-relaxed text-[#071830] dark:text-[#E9D4B5]">
                        {detail.college.portal_check_steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {/* Campus Life: Culturals, Fests, Sports, NCC, NSS, Classes */}
                  {detail.college.campus_life && Object.keys(detail.college.campus_life).length > 0 && (
                    <div className="rounded-md border border-[#B57E42]/65 p-4 dark:border-[#B57E42]/40">
                      <h3 className="text-xs font-semibold text-[#071830] dark:text-white">
                        Campus Life: Culturals, Fests, Sports, NCC, NSS &amp; Classes
                      </h3>
                      <dl className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                        {(detail.college.campus_life.culturals_and_fests || detail.college.campus_life.culturals || detail.college.campus_life.fests) && (
                          <div className="sm:col-span-2">
                            <dt className="font-semibold text-[#8C5C27] dark:text-[#DFC399]">Culturals &amp; Annual Fests</dt>
                            <dd className="mt-0.5 text-[#071830] dark:text-[#E9D4B5]">
                              {detail.college.campus_life.culturals_and_fests ||
                                [detail.college.campus_life.culturals, detail.college.campus_life.fests].filter(Boolean).join(' · ')}
                            </dd>
                          </div>
                        )}
                        {detail.college.campus_life.sports && (
                          <div>
                            <dt className="font-semibold text-[#8C5C27] dark:text-[#DFC399]">Sports</dt>
                            <dd className="mt-0.5 text-[#071830] dark:text-[#E9D4B5]">{detail.college.campus_life.sports}</dd>
                          </div>
                        )}
                        {detail.college.campus_life.ncc && (
                          <div>
                            <dt className="font-semibold text-[#8C5C27] dark:text-[#DFC399]">NCC</dt>
                            <dd className="mt-0.5 text-[#071830] dark:text-[#E9D4B5]">{detail.college.campus_life.ncc}</dd>
                          </div>
                        )}
                        {detail.college.campus_life.nss && (
                          <div>
                            <dt className="font-semibold text-[#8C5C27] dark:text-[#DFC399]">NSS</dt>
                            <dd className="mt-0.5 text-[#071830] dark:text-[#E9D4B5]">{detail.college.campus_life.nss}</dd>
                          </div>
                        )}
                        {(detail.college.campus_life.classes_and_academics || detail.college.campus_life.classes) && (
                          <div className="sm:col-span-2">
                            <dt className="font-semibold text-[#8C5C27] dark:text-[#DFC399]">Classes &amp; Academic Schedule</dt>
                            <dd className="mt-0.5 text-[#071830] dark:text-[#E9D4B5]">
                              {detail.college.campus_life.classes_and_academics || detail.college.campus_life.classes}
                            </dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  )}

                  {/* Programs / Branches */}
                  <div>
                    <h3 className="text-xs font-semibold text-[#273B56] dark:text-[#E9D4B5]">
                      Available Programs / Branches ({detail.courses.length})
                    </h3>
                    <div className="mt-2 overflow-x-auto rounded border border-[#B57E42]/65 dark:border-[#B57E42]/40">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#F4E7D3] dark:bg-[#071830]">
                          <tr>
                            <th className="px-3 py-2">Program</th>
                            <th className="px-3 py-2 text-right">Intake</th>
                            <th className="px-3 py-2 text-right">Annual Tuition</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
                          {detail.courses.map((c) => (
                            <tr key={c.code}>
                              <td className="px-3 py-2 font-medium">{c.name} ({c.code})</td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">{c.intake}</td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {formatRupees(c.annual_tuition_fee)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Cutoffs */}
                  <div>
                    <h3 className="text-xs font-semibold text-[#273B56] dark:text-[#E9D4B5]">
                      Historical Closing Ranks (2024–25 Reference)
                    </h3>
                    <div className="mt-2 max-h-48 overflow-y-auto rounded border border-[#B57E42]/65 dark:border-[#B57E42]/40">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-[#F4E7D3] dark:bg-[#071830]">
                          <tr>
                            <th className="px-3 py-2">Program</th>
                            <th className="px-3 py-2">Year</th>
                            <th className="px-3 py-2">Category</th>
                            <th className="px-3 py-2 text-right">Closing Rank</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
                          {detail.cutoffs.slice(0, 24).map((ct) => (
                            <tr key={ct.id}>
                              <td className="px-3 py-1.5 font-medium">{ct.course_code}</td>
                              <td className="px-3 py-1.5 font-mono">{ct.academic_year}</td>
                              <td className="px-3 py-1.5">{ct.category}</td>
                              <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                                {ct.closing_rank.toLocaleString('en-IN')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#B57E42]/65 pt-4 dark:border-[#B57E42]/40">
                    <span className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
                      Source: {detail.college.source_title} ({detail.college.source_date})
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleCompareCode(detail.college.code)}
                      className="rounded-md bg-[#071830] px-4 py-2 text-xs font-medium text-white hover:bg-[#101F30]"
                    >
                      {compareCodes.includes(detail.college.code) ? 'Remove from Comparison' : 'Add to Comparison'}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Real-Time Live Web Lookup Drawer for ANY College in India or Worldwide */}
      {liveLookupOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50"
          role="dialog"
          aria-modal="true"
          aria-label="Live Web College Lookup"
        >
          <div className="flex h-full w-full max-w-2xl flex-col bg-[#DFC399] p-6 shadow-xl overflow-y-auto dark:bg-[#101F30]">
            <div className="flex items-start justify-between gap-4 border-b border-[#B57E42]/65 pb-4 dark:border-[#B57E42]/40">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8C5C27] dark:text-[#DFC399]">
                  <Globe className="h-3.5 w-3.5" /> Real-Time Google Search Institutional Verifier
                </p>
                <h2 className="mt-1 text-lg font-bold text-[#071830] dark:text-white">
                  Live Lookup for Any College or University
                </h2>
                <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                  Enter any college name or paste an official portal URL (in Andhra Pradesh, India, or worldwide) for real-time official links, fees, courses, portal steps, and campus life.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLiveLookupOpen(false)}
                aria-label="Close live lookup"
                className="rounded-md p-1.5 text-[#273B56] hover:bg-[#E9D4B5] dark:text-[#E9D4B5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runLiveCollegeLookup();
              }}
              className="mt-4 flex gap-2"
            >
              <input
                type="text"
                value={liveQuery}
                onChange={(e) => setLiveQuery(e.target.value)}
                placeholder="e.g. IIT Madras, CMC Vellore, Sri Padmavati Mahila University, or paste a URL..."
                className="flex-1 rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
              />
              <button
                type="submit"
                disabled={liveLoading || !liveQuery.trim()}
                className="rounded-md bg-[#071830] px-4 py-2 text-xs font-semibold text-white hover:bg-[#101F30] disabled:opacity-50 whitespace-nowrap"
              >
                {liveLoading ? 'Searching Live...' : 'Lookup Live'}
              </button>
            </form>

            {liveError && (
              <div className="mt-4 rounded-md border border-[#B42318]/30 bg-[#FEF3F2] px-4 py-3 text-xs text-[#B42318] dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                {liveError}
              </div>
            )}

            {liveLoading && (
              <p className="mt-6 text-sm text-[#273B56] dark:text-[#E9D4B5]">
                Searching live official web sources for &ldquo;{liveQuery}&rdquo;...
              </p>
            )}

            {!liveLoading && liveResult && (
              <div className="mt-5 space-y-4">
                <div className="rp-markdown text-sm leading-relaxed text-[#071830] dark:text-[#F4E7D3]">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      a: ({ href, children }) =>
                        isSafeHttpUrl(href) ? (
                          <a href={href} target="_blank" rel="noopener noreferrer" className="text-[#071830] hover:underline">
                            {children}
                          </a>
                        ) : (
                          <span>{children}</span>
                        ),
                    }}
                  >
                    {liveResult.report_markdown}
                  </ReactMarkdown>
                </div>

                {liveResult.sources.length > 0 && (
                  <div className="border-t border-[#B57E42]/65 pt-3 dark:border-[#B57E42]/40">
                    <p className="text-xs font-semibold text-[#071830] dark:text-white">
                      Live Web Sources ({liveResult.sources.length}) · Fetched {liveResult.fetched_at.slice(0, 16).replace('T', ' ')} UTC
                    </p>
                    <ul className="mt-2 space-y-1 text-xs">
                      {liveResult.sources.map((src) => (
                        <li key={src.uri}>
                          <a
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#071830] hover:underline"
                          >
                            {src.title} <ExternalLink className="h-3 w-3" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
