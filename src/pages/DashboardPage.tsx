import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  MessageSquare,
  RefreshCw,
  Save,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { apiFetch } from '../services/api';
import { formatRupees, isSafeHttpUrl, type AdmissionCycle, type StudentProfile } from '../types/portal';

const JOURNEY_STEPS = [
  { key: 'profile', label: 'Student Profile', to: '/dashboard#profile' },
  { key: 'eligibility', label: 'Eligibility Check', to: '/eligibility' },
  { key: 'shortlist', label: 'College Shortlist', to: '/colleges' },
  { key: 'documents', label: 'Document Preparation', to: '/documents' },
  { key: 'counselling', label: 'Counselling Guidance', to: '/assistant' },
  { key: 'reporting', label: 'Reporting Checklist', to: '/documents' },
];

interface DashboardResponse {
  authenticated: boolean;
  profile: StudentProfile | null;
  profile_completion_pct: number;
  saved_colleges: Array<{
    college_id: number;
    code: string;
    short_name: string;
    location: string;
    accreditation: string;
    annual_tuition_fee: number | null;
  }>;
  pending_documents_count: number;
  completed_documents_count: number;
  recent_conversations: Array<{ id: number; title: string; updated_at: string; academic_year: string }>;
  admission_notices: AdmissionCycle[];
  suggested_colleges: Array<{
    college_id: number;
    code: string;
    short_name: string;
    location: string;
    tier: string;
    historical_closing_rank: number | null;
    annual_tuition_fee: number | null;
    match_score: number;
  }>;
}

export function DashboardPage() {
  const { user, openAuthModal, academicYear } = usePortal();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Profile form state
  const [examCode, setExamCode] = useState('AP_EAPCET');
  const [rank, setRank] = useState('');
  const [interPct, setInterPct] = useState('');
  const [branch, setBranch] = useState('CSE');
  const [location, setLocation] = useState('');
  const [budget, setBudget] = useState('150000');
  const [category, setCategory] = useState('');
  const [hostelRequired, setHostelRequired] = useState(false);
  const [completedSteps, setCompletedSteps] = useState<string[]>(['profile']);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  // Real-time live official bulletins (Google Search grounded)
  const [liveBulletins, setLiveBulletins] = useState<{
    fetched_at: string;
    summary_markdown: string;
    sources: Array<{ title: string; uri: string }>;
  } | null>(null);
  const [liveBulletinsLoading, setLiveBulletinsLoading] = useState(false);
  const [liveBulletinsError, setLiveBulletinsError] = useState('');

  const loadLiveBulletins = useCallback(async (forceRefresh = false) => {
    setLiveBulletinsLoading(true);
    setLiveBulletinsError('');
    try {
      const resp = await apiFetch<{
        fetched_at: string;
        summary_markdown: string;
        sources: Array<{ title: string; uri: string }>;
      }>(forceRefresh ? '/live-updates/refresh' : '/live-updates', {
        method: forceRefresh ? 'POST' : 'GET',
      });
      setLiveBulletins(resp);
    } catch (err) {
      setLiveBulletinsError(err instanceof Error ? err.message : 'Unable to fetch live updates.');
    } finally {
      setLiveBulletinsLoading(false);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await apiFetch<DashboardResponse>(`/dashboard?year=${encodeURIComponent(academicYear)}`);
      setData(resp);
      if (resp.profile) {
        setExamCode(resp.profile.exam_code || 'AP_EAPCET');
        setRank(resp.profile.entrance_rank ? String(resp.profile.entrance_rank) : '');
        setInterPct(resp.profile.inter_percentage ? String(resp.profile.inter_percentage) : '');
        setBranch(resp.profile.preferred_branch || 'CSE');
        setLocation(resp.profile.preferred_location || '');
        setBudget(resp.profile.annual_budget ? String(resp.profile.annual_budget) : '150000');
        setCategory(resp.profile.category || '');
        setHostelRequired(Boolean(resp.profile.hostel_required));
        setCompletedSteps(resp.profile.completed_steps || ['profile']);
      }
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [academicYear]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, user]);

  useEffect(() => {
    loadLiveBulletins(false);
  }, [loadLiveBulletins]);

  async function saveProfile(nextSteps?: string[]) {
    if (!user) {
      openAuthModal('login');
      return;
    }
    setSaving(true);
    setSaveMessage('');
    setSaveError('');
    try {
      const stepsToSave = nextSteps ?? completedSteps;
      await apiFetch('/profile', {
        method: 'PUT',
        body: JSON.stringify({
          exam_code: examCode,
          entrance_rank: rank ? Number(rank) : null,
          inter_percentage: interPct ? Number(interPct) : null,
          preferred_branch: branch,
          preferred_location: location,
          annual_budget: budget ? Number(budget) : 150000,
          category,
          hostel_required: hostelRequired,
          admission_year: academicYear,
          completed_steps: stepsToSave,
        }),
      });
      setCompletedSteps(stepsToSave);
      setSaveMessage('Profile and admission progress saved to database.');
      await loadDashboard();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  function toggleStep(stepKey: string) {
    const updated = completedSteps.includes(stepKey)
      ? completedSteps.filter((s) => s !== stepKey)
      : [...completedSteps, stepKey];
    setCompletedSteps(updated);
    if (user) {
      saveProfile(updated);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] dark:border-[#B57E42]/40 dark:bg-[#101F30] animate-pulse" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] dark:border-[#B57E42]/40 dark:bg-[#101F30] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Navy Blue Dashboard Header Banner */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#B57E42]/60 bg-[#071830] px-6 py-5 text-[#F4E7D3] shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F4E7D3]">
            {user ? `Welcome back, ${user.full_name}` : 'Student Admission Dashboard'}
          </h1>
          <p className="mt-1 text-sm text-[#E9D4B5]/85">
            {user
              ? `Tracking your ${academicYear} admission preparation using live saved records.`
              : 'Sign in or create a free student account to persist your profile, shortlist, and checklist.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!user && (
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="rounded-md border border-[#B57E42] bg-[#101F30] px-4 py-2 text-sm font-medium text-[#E9D4B5] hover:bg-[#1B3252] whitespace-nowrap"
            >
              Create Account
            </button>
          )}
          <Link
            to="/assistant"
            className="inline-flex items-center gap-2 rounded-md bg-[#B57E42] px-4 py-2 text-sm font-semibold text-[#071830] hover:bg-[#C99457] whitespace-nowrap"
          >
            <MessageSquare className="h-4 w-4" />
            Ask AI Assistant
          </Link>
        </div>
      </div>

      {/* 4-Column Live KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <p className="text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">Profile Completion</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#071830] dark:text-white">
            {data?.profile_completion_pct ?? 0}%
          </p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-[#C8A26B] dark:bg-[#1B3252] overflow-hidden">
            <div
              className="h-full bg-[#071830]"
              style={{ width: `${data?.profile_completion_pct ?? 0}%` }}
            />
          </div>
        </div>

        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <p className="text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">Saved Colleges</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#071830] dark:text-white">
            {data?.saved_colleges.length ?? 0}
          </p>
          <Link to="/saved" className="mt-1 inline-block text-xs font-medium text-[#071830] hover:underline">
            Manage shortlist →
          </Link>
        </div>

        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <p className="text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">Pending Documents</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#071830] dark:text-white">
            {data?.pending_documents_count ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5] tabular-nums">
            {data?.completed_documents_count ?? 0} ready for verification
          </p>
        </div>

        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <p className="text-xs font-medium text-[#273B56] dark:text-[#E9D4B5]">Annual Education Budget</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#071830] dark:text-white">
            {formatRupees(Number(budget) || 150000)}
          </p>
          <Link to="/scholarships" className="mt-1 inline-block text-xs font-medium text-[#071830] hover:underline">
            Open cost calculator →
          </Link>
        </div>
      </div>

      {/* Admission Journey Stepper */}
      <section
        id="journey"
        className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 dark:border-[#B57E42]/40 dark:bg-[#101F30]"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-[#B57E42]/65 pb-4 dark:border-[#B57E42]/40">
          <div>
            <h2 className="text-base font-semibold text-[#071830] dark:text-white">
              Admission Preparation Workflow
            </h2>
            <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
              Track your guidance milestones below. Completing steps here organizes your preparation and does not submit an official counselling application.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#273B56] dark:text-[#E9D4B5]">
            {completedSteps.length} / {JOURNEY_STEPS.length} milestones marked
          </span>
        </div>

        <ol className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {JOURNEY_STEPS.map((step, idx) => {
            const done = completedSteps.includes(step.key);
            return (
              <li
                key={step.key}
                className={`rounded-md border p-3.5 transition-colors ${
                  done
                    ? 'border-[#16794B]/40 bg-[#F0FDF4] dark:border-emerald-800 dark:bg-emerald-950/30'
                    : 'border-[#B57E42]/65 bg-[#F4E7D3] dark:border-[#B57E42]/40 dark:bg-[#071830]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-[#273B56] dark:text-[#E9D4B5]">0{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => toggleStep(step.key)}
                    aria-label={`Mark ${step.label} as ${done ? 'incomplete' : 'complete'}`}
                    className={`flex h-6 w-6 items-center justify-center rounded border text-xs ${
                      done
                        ? 'border-[#16794B] bg-[#16794B] text-white'
                        : 'border-[#B57E42]/65 bg-[#DFC399] text-transparent hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#101F30]'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2 text-sm font-semibold text-[#071830] dark:text-white">{step.label}</p>
                <Link to={step.to} className="mt-1 inline-block text-xs font-medium text-[#071830] hover:underline">
                  Open stage →
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Main Two-Column Grid: Student Profile Form + Suggested & Saved Colleges */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Student Academic Profile Form */}
        <section
          id="profile"
          className="lg:col-span-5 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 dark:border-[#B57E42]/40 dark:bg-[#101F30]"
        >
          <h2 className="text-base font-semibold text-[#071830] dark:text-white">Student Academic Profile</h2>
          <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5]">
            Used to personalize AI Assistant guidance and college matches. Only relevant academic parameters are requested.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveProfile();
            }}
            className="mt-5 space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-exam" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                  Entrance Examination
                </label>
                <select
                  id="prof-exam"
                  value={examCode}
                  onChange={(e) => setExamCode(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
                >
                  <option value="AP_EAPCET">AP EAPCET</option>
                  <option value="TG_EAPCET">TG EAPCET</option>
                  <option value="JEE_MAIN">JEE Main (JoSAA)</option>
                  <option value="JEE_ADVANCED">JEE Advanced</option>
                </select>
              </div>
              <div>
                <label htmlFor="prof-rank" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                  Entrance Rank
                </label>
                <input
                  id="prof-rank"
                  type="number"
                  min={1}
                  value={rank}
                  onChange={(e) => setRank(e.target.value)}
                  placeholder="e.g. 15000"
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm font-mono tabular-nums dark:border-[#B57E42]/40 dark:bg-[#071830]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-inter" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                  Inter / Class 12 (%)
                </label>
                <input
                  id="prof-inter"
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={interPct}
                  onChange={(e) => setInterPct(e.target.value)}
                  placeholder="e.g. 88.5"
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm font-mono tabular-nums dark:border-[#B57E42]/40 dark:bg-[#071830]"
                />
              </div>
              <div>
                <label htmlFor="prof-branch" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                  Preferred Branch
                </label>
                <select
                  id="prof-branch"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
                >
                  <option value="CSE">CSE</option>
                  <option value="CSM">AI &amp; ML (CSM)</option>
                  <option value="CSD">Data Science (CSD)</option>
                  <option value="IT">Information Technology (IT)</option>
                  <option value="ECE">ECE</option>
                  <option value="EEE">EEE</option>
                  <option value="MECH">Mechanical</option>
                  <option value="CIVIL">Civil</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-loc" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                  Preferred Location / City
                </label>
                <input
                  id="prof-loc"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Vijayawada, Guntur"
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
                />
              </div>
              <div>
                <label htmlFor="prof-budget" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                  Annual Tuition Budget (₹)
                </label>
                <input
                  id="prof-budget"
                  type="number"
                  min={10000}
                  step={5000}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm font-mono tabular-nums dark:border-[#B57E42]/40 dark:bg-[#071830]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-end">
              <div>
                <label htmlFor="prof-cat" className="block text-xs font-medium text-[#071830] dark:text-[#F4E7D3]">
                  Reservation Category (Optional)
                </label>
                <select
                  id="prof-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
                >
                  <option value="">Not specified (Defaults to OC)</option>
                  <option value="OC">OC (General)</option>
                  <option value="EWS">EWS</option>
                  <option value="BC-A">BC-A</option>
                  <option value="BC-B">BC-B</option>
                  <option value="BC-D">BC-D</option>
                  <option value="SC">SC</option>
                  <option value="ST">ST</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm text-[#071830] dark:text-[#F4E7D3] pb-2">
                <input
                  type="checkbox"
                  checked={hostelRequired}
                  onChange={(e) => setHostelRequired(e.target.checked)}
                  className="h-4 w-4 rounded border-[#B57E42]/65"
                />
                Hostel accommodation required
              </label>
            </div>

            {saveMessage && (
              <p className="text-xs font-medium text-[#16794B] dark:text-emerald-400" role="status">
                {saveMessage}
              </p>
            )}
            {saveError && (
              <p className="text-xs font-medium text-[#B42318] dark:text-red-400" role="alert">
                {saveError}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-md bg-[#071830] px-4 py-2 text-sm font-medium text-white hover:bg-[#101F30] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : user ? 'Save Profile Changes' : 'Sign In to Save Profile'}
            </button>
          </form>
        </section>

        {/* Suggested Colleges & Recent Activity */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
            <div className="flex items-center justify-between gap-4 border-b border-[#B57E42]/65 pb-3 dark:border-[#B57E42]/40">
              <div>
                <h2 className="text-base font-semibold text-[#071830] dark:text-white">
                  Suggested Colleges Based on Profile
                </h2>
                <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
                  Historical cutoff alignment and preference fit. Never represents guaranteed allotment.
                </p>
              </div>
              <Link to="/colleges" className="text-xs font-medium text-[#071830] hover:underline whitespace-nowrap">
                Explore all →
              </Link>
            </div>

            <div className="mt-4 divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
              {(data?.suggested_colleges || []).length === 0 ? (
                <p className="py-4 text-sm text-[#273B56] dark:text-[#E9D4B5]">
                  No suggestions match your current filters. Adjust your rank, branch, or location in the profile form.
                </p>
              ) : (
                data!.suggested_colleges.map((col) => (
                  <div key={col.code} className="flex flex-wrap items-center justify-between gap-4 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#071830] dark:text-white">{col.short_name}</p>
                      <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
                        {col.location} · {col.tier} · Tuition {formatRupees(col.annual_tuition_fee)}/yr
                      </p>
                    </div>
                    <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                      <span>
                        Close: {col.historical_closing_rank ? col.historical_closing_rank.toLocaleString('en-IN') : 'Unavailable'}
                      </span>
                      <span className="font-semibold text-[#071830]">{col.match_score}/100</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Recent Conversations */}
            <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <div className="flex items-center justify-between border-b border-[#B57E42]/65 pb-3 dark:border-[#B57E42]/40">
                <h2 className="text-sm font-semibold text-[#071830] dark:text-white">Recent Conversations</h2>
                <Link to="/assistant" className="text-xs font-medium text-[#071830] hover:underline">
                  New chat
                </Link>
              </div>
              <div className="mt-3 space-y-2.5">
                {(data?.recent_conversations || []).length === 0 ? (
                  <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">
                    No conversations yet. Start a session in the AI Assistant.
                  </p>
                ) : (
                  data!.recent_conversations.map((conv) => (
                    <Link
                      key={conv.id}
                      to={`/assistant?conv=${conv.id}`}
                      className="block rounded-md border border-[#B57E42]/65 p-2.5 hover:border-[#071830] dark:border-[#B57E42]/40"
                    >
                      <p className="text-xs font-medium text-[#071830] dark:text-white truncate">{conv.title}</p>
                      <p className="mt-0.5 text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
                        Cycle {conv.academic_year} · {conv.updated_at.slice(0, 10)}
                      </p>
                    </Link>
                  ))
                )}
              </div>
            </section>

            {/* Real-Time Official Admission Bulletins (Live Web Grounded) */}
            <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <div className="flex items-center justify-between gap-2 border-b border-[#B57E42]/65 pb-3 dark:border-[#B57E42]/40">
                <div className="flex items-center gap-1.5">
                  <Globe className="h-4 w-4 text-[#8C5C27]" />
                  <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                    Live Official Bulletins
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => loadLiveBulletins(true)}
                  disabled={liveBulletinsLoading}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#071830] hover:underline disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${liveBulletinsLoading ? 'animate-spin' : ''}`} />
                  {liveBulletinsLoading ? 'Refreshing...' : 'Refresh Live'}
                </button>
              </div>
              <div className="mt-3 text-xs">
                {liveBulletinsLoading && !liveBulletins ? (
                  <p className="text-[#273B56] dark:text-[#E9D4B5]">
                    Checking live official portals (APSCHE, Dr. NTR UHS, OAMDC, NTA)...
                  </p>
                ) : liveBulletinsError ? (
                  <p className="text-[#B42318]">{liveBulletinsError}</p>
                ) : liveBulletins ? (
                  <div className="space-y-2.5">
                    <div className="rp-markdown text-xs leading-relaxed text-[#071830] dark:text-[#E9D4B5]">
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
                        {liveBulletins.summary_markdown}
                      </ReactMarkdown>
                    </div>
                    {liveBulletins.sources.length > 0 && (
                      <div className="border-t border-[#B57E42]/65 pt-2 dark:border-[#B57E42]/40">
                        <p className="text-[11px] font-medium text-[#273B56] dark:text-[#E9D4B5]">
                          Live Sources ({liveBulletins.fetched_at.slice(0, 16).replace('T', ' ')} UTC):
                        </p>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                          {liveBulletins.sources.slice(0, 4).map((s) => (
                            <a
                              key={s.uri}
                              href={s.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-[11px] text-[#071830] hover:underline"
                            >
                              {s.title} <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </section>

            {/* Admission Timeline */}
            <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <div className="flex items-center justify-between border-b border-[#B57E42]/65 pb-3 dark:border-[#B57E42]/40">
                <h2 className="text-sm font-semibold text-[#071830] dark:text-white">Reference Timeline</h2>
                <Link to="/help" className="text-xs font-medium text-[#071830] hover:underline">
                  Official links
                </Link>
              </div>
              <div className="mt-3 space-y-3">
                {(data?.admission_notices || []).slice(0, 4).map((n) => (
                  <div key={n.id} className="text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#071830] dark:text-white">{n.exam_code.replace('_', ' ')}</span>
                      <span className="font-mono text-[11px] text-[#273B56] dark:text-[#E9D4B5]">{n.event_date}</span>
                    </div>
                    <p className="mt-0.5 text-[#273B56] dark:text-[#E9D4B5]">{n.title}</p>
                    {isSafeHttpUrl(n.official_url) && (
                      <a
                        href={n.official_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#071830] hover:underline"
                      >
                        Official portal <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Quick Action Bar */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Link
          to="/eligibility"
          className="flex items-center justify-between rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-4 hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#101F30]"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-[#071830]" />
            <div>
              <p className="text-sm font-semibold">Run Eligibility Check</p>
              <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">Deterministic rule verification</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#273B56]" />
        </Link>
        <Link
          to="/documents"
          className="flex items-center justify-between rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-4 hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#101F30]"
        >
          <div className="flex items-center gap-3">
            <FileText className="h-5 w-5 text-[#8C5C27]" />
            <div>
              <p className="text-sm font-semibold">Update Document Checklist</p>
              <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">Track required certificates</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#273B56]" />
        </Link>
        <Link
          to="/saved"
          className="flex items-center justify-between rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-4 hover:border-[#071830] dark:border-[#B57E42]/40 dark:bg-[#101F30]"
        >
          <div className="flex items-center gap-3">
            <Bookmark className="h-5 w-5 text-[#071830] dark:text-[#DFC399]" />
            <div>
              <p className="text-sm font-semibold">Review Saved Colleges</p>
              <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">Shortlist and compare up to 4</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#273B56]" />
        </Link>
      </div>
    </div>
  );
}
