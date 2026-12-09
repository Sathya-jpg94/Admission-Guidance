import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { usePortal } from '../context/PortalContext';
import { apiFetch } from '../services/api';
import type { AuthUser } from '../types/portal';

interface AdminStatus {
  hasEnvPasscode: boolean;
  hasClaimedAdmin: boolean;
  requiresSetup: boolean;
}

interface AdminAnalytics {
  provider: { activeProvider: string; reasoningModel: string; fastModel: string };
  totals: Record<string, number>;
  agent_stats: Array<{ agent_name: string; run_count: number; avg_ms: number }>;
  feedback: Array<{ id: number; rating: string; comment: string; created_at: string; model_used: string }>;
  source_status_breakdown: Array<{ verification_status: string; count: number }>;
  audit_logs: Array<{ id: number; action: string; resource_type: string; resource_id: string; created_at: string }>;
}

interface FeeCoverageReport {
  generated_at: string;
  scope_note: string;
  totals: {
    total_institutions: number;
    ap_institutions: number;
    verified_tuition_count: number;
    missing_tuition_count: number;
    verified_hostel_fee_count: number;
    verified_bus_fee_count: number;
    residential_or_no_bus_count: number;
    verified_go_count: number;
    fee_history_records: number;
    seat_matrix_records: number;
  };
  by_stream: Array<{
    stream: string;
    total: number;
    with_tuition: number;
    with_hostel_fee: number;
    with_bus_fee: number;
    min_tuition: number | null;
    max_tuition: number | null;
  }>;
  recent_ingestion_runs: Array<{
    id: number;
    source_name: string;
    records_processed: number;
    records_updated: number;
    missing_fee_count: number;
    completed_at: string;
  }>;
}

export function AdminDashboardPage() {
  const { user, setSession, openAuthModal } = usePortal();
  const [adminStatus, setAdminStatus] = useState<AdminStatus | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [coverage, setCoverage] = useState<FeeCoverageReport | null>(null);
  const [syncingFees, setSyncingFees] = useState(false);
  const [loading, setLoading] = useState(true);

  // First-run admin claim form
  const [claimName, setClaimName] = useState('Portal Administrator');
  const [claimEmail, setClaimEmail] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [claimError, setClaimError] = useState('');
  const [claiming, setClaiming] = useState(false);

  // Add college form
  const [colCode, setColCode] = useState('');
  const [colName, setColName] = useState('');
  const [colLoc, setColLoc] = useState('');
  const [colTuition, setColTuition] = useState('');
  const [colUrl, setColUrl] = useState('');
  const [colMsg, setColMsg] = useState('');
  const [colErr, setColErr] = useState('');
  const [reindexing, setReindexing] = useState(false);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const status = await apiFetch<AdminStatus>('/auth/admin-status');
      setAdminStatus(status);
      if (user?.role === 'admin') {
        const [data, dq] = await Promise.all([
          apiFetch<AdminAnalytics>('/admin/analytics'),
          apiFetch<FeeCoverageReport>('/admin/data-quality').catch(() => null),
        ]);
        setAnalytics(data);
        setCoverage(dq);
      } else {
        setAnalytics(null);
        setCoverage(null);
      }
    } catch {
      setAnalytics(null);
      setCoverage(null);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  async function handleClaimAdmin(e: React.FormEvent) {
    e.preventDefault();
    setClaimError('');
    setClaiming(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({
          full_name: claimName.trim(),
          email: claimEmail.trim(),
          password: claimPassword,
        }),
      });
      setSession(res.token, res.user);
      setClaimPassword('');
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Unable to claim admin access.');
    } finally {
      setClaiming(false);
    }
  }

  async function handleCreateCollege(e: React.FormEvent) {
    e.preventDefault();
    setColMsg('');
    setColErr('');
    try {
      await apiFetch('/admin/colleges', {
        method: 'POST',
        body: JSON.stringify({
          code: colCode,
          name: colName,
          short_name: colName,
          location: colLoc,
          annual_tuition_fee: colTuition ? Number(colTuition) : null,
          official_url: colUrl,
        }),
      });
      setColMsg(`Added verified college record ${colCode.toUpperCase()}.`);
      setColCode('');
      setColName('');
      setColLoc('');
      setColTuition('');
      setColUrl('');
      await loadAnalytics();
    } catch (err) {
      setColErr(err instanceof Error ? err.message : 'Unable to add college.');
    }
  }

  async function triggerReindex() {
    setReindexing(true);
    try {
      await apiFetch('/knowledge/reindex', { method: 'POST' });
      await loadAnalytics();
    } finally {
      setReindexing(false);
    }
  }

  async function triggerFeeSync() {
    setSyncingFees(true);
    try {
      const res = await apiFetch<{ coverage: FeeCoverageReport }>('/admin/ingestion/run', { method: 'POST' });
      if (res.coverage) setCoverage(res.coverage);
      await loadAnalytics();
    } finally {
      setSyncingFees(false);
    }
  }

  if (loading) {
    return <div className="text-sm text-[#273B56]">Checking administrator access...</div>;
  }

  // First-run admin setup claim screen (secure pattern when ADMIN_PASSCODE is unset and no admin exists)
  if (!user || user.role !== 'admin') {
    return (
      <div className="mx-auto max-w-lg py-8">
        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <div className="flex items-center gap-2 text-[#071830] dark:text-white">
            <ShieldCheck className="h-5 w-5 text-[#071830]" />
            <h1 className="font-display text-lg font-bold">Administrator Access</h1>
          </div>

          {adminStatus?.requiresSetup ? (
            <>
              <p className="mt-2 text-sm text-[#273B56] dark:text-[#E9D4B5]">
                No administrator account has been configured yet. Complete this one-time setup to claim administrator access for knowledge base ingestion, college data management, and analytics.
              </p>
              <form onSubmit={handleClaimAdmin} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="adm-name" className="block text-xs font-medium">Administrator Name</label>
                  <input
                    id="adm-name"
                    type="text"
                    required
                    value={claimName}
                    onChange={(e) => setClaimName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
                  />
                </div>
                <div>
                  <label htmlFor="adm-email" className="block text-xs font-medium">Administrator Email</label>
                  <input
                    id="adm-email"
                    type="email"
                    required
                    value={claimEmail}
                    onChange={(e) => setClaimEmail(e.target.value)}
                    placeholder="admin@institution.edu"
                    className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
                  />
                </div>
                <div>
                  <label htmlFor="adm-pass" className="block text-xs font-medium">Choose Password (min 8 characters)</label>
                  <input
                    id="adm-pass"
                    type="password"
                    required
                    minLength={8}
                    value={claimPassword}
                    onChange={(e) => setClaimPassword(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
                  />
                </div>
                {claimError && <p className="text-xs text-[#B42318]">{claimError}</p>}
                <button
                  type="submit"
                  disabled={claiming}
                  className="w-full rounded-md bg-[#071830] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#101F30] disabled:opacity-60"
                >
                  {claiming ? 'Configuring Admin...' : 'Claim Administrator Access'}
                </button>
              </form>
            </>
          ) : (
            <div className="mt-3 space-y-4">
              <p className="text-sm text-[#273B56] dark:text-[#E9D4B5]">
                This panel is restricted to authorized administrators. Sign in with an administrator account to manage institutional records, knowledge ingestion, and audit logs.
              </p>
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="rounded-md bg-[#071830] px-4 py-2 text-sm font-medium text-white hover:bg-[#101F30]"
              >
                Sign In as Administrator
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
            Admin Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
            Live database metrics, agent execution latency, college record management, feedback review, and audit logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={triggerFeeSync}
            disabled={syncingFees}
            className="inline-flex items-center gap-2 rounded-md border border-[#071830] bg-[#DFC399] px-4 py-2 text-xs font-semibold text-[#071830] hover:bg-[#D2B07E] dark:border-[#B57E42] dark:bg-[#101F30] dark:text-[#F4E7D3]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingFees ? 'animate-spin' : ''}`} />
            {syncingFees ? 'Syncing Fees...' : 'Sync APHERMC Fees'}
          </button>
          <button
            type="button"
            onClick={triggerReindex}
            disabled={reindexing}
            className="inline-flex items-center gap-2 rounded-md bg-[#071830] px-4 py-2 text-xs font-medium text-white hover:bg-[#101F30]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reindexing ? 'animate-spin' : ''}`} />
            Rebuild RAG Index
          </button>
        </div>
      </div>

      {/* Real DB Totals */}
      {analytics && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              { label: 'Registered Users', val: analytics.totals.users },
              { label: 'Conversations / Messages', val: `${analytics.totals.conversations} / ${analytics.totals.messages}` },
              { label: 'Colleges / Cutoffs', val: `${analytics.totals.colleges} / ${analytics.totals.cutoffs}` },
              { label: 'Active AI Provider', val: `${analytics.provider.activeProvider} (${analytics.provider.reasoningModel})` },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-4 dark:border-[#B57E42]/40 dark:bg-[#101F30]"
              >
                <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">{item.label}</p>
                <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-[#071830] dark:text-white truncate">
                  {item.val}
                </p>
              </div>
            ))}
          </div>

          {/* AP Higher Education Fee Coverage & Data-Quality Audit */}
          {coverage && (
            <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                    AP Higher Education Fee Coverage &amp; Data-Quality Audit
                  </h2>
                  <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                    {coverage.scope_note}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-[#8C5C27] dark:text-[#DFC399]">
                  {coverage.totals.verified_go_count}/{coverage.totals.total_institutions} G.O. Verified · {coverage.totals.missing_tuition_count} Missing
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                {[
                  { label: 'AP Colleges', val: coverage.totals.ap_institutions },
                  { label: 'Verified Tuition', val: coverage.totals.verified_tuition_count },
                  { label: 'Hostel Fees', val: coverage.totals.verified_hostel_fee_count },
                  { label: 'Bus / Transport', val: coverage.totals.verified_bus_fee_count },
                  { label: 'Fee History Rows', val: coverage.totals.fee_history_records },
                  { label: 'Seat Matrices', val: coverage.totals.seat_matrix_records },
                ].map((m) => (
                  <div key={m.label} className="rounded border border-[#B57E42]/55 bg-[#F4E7D3] p-2.5 dark:border-[#B57E42]/35 dark:bg-[#071830]">
                    <p className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">{m.label}</p>
                    <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#071830] dark:text-white">{m.val}</p>
                  </div>
                ))}
              </div>

              <div className="mt-4 overflow-x-auto rounded border border-[#B57E42]/55 dark:border-[#B57E42]/35">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F4E7D3] dark:bg-[#071830]">
                    <tr>
                      <th className="px-3 py-1.5">AP Stream</th>
                      <th className="px-3 py-1.5 text-right">Colleges</th>
                      <th className="px-3 py-1.5 text-right">Tuition</th>
                      <th className="px-3 py-1.5 text-right">Hostel</th>
                      <th className="px-3 py-1.5 text-right">Bus</th>
                      <th className="px-3 py-1.5 text-right">Annual Tuition Range</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
                    {coverage.by_stream.map((row) => (
                      <tr key={row.stream}>
                        <td className="px-3 py-1.5 font-medium">{row.stream}</td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums">{row.total}</td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums">{row.with_tuition}</td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums">{row.with_hostel_fee}</td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums">{row.with_bus_fee}</td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                          {row.min_tuition !== null && row.max_tuition !== null
                            ? `₹${row.min_tuition.toLocaleString('en-IN')}–₹${row.max_tuition.toLocaleString('en-IN')}`
                            : 'Unavailable'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Agent Run Analytics */}
            <section className="lg:col-span-7 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                Recorded Specialist Agent Executions
              </h2>
              {analytics.agent_stats.length === 0 ? (
                <p className="mt-4 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                  No agent runs recorded yet. Send a query in the AI Assistant to populate real execution telemetry.
                </p>
              ) : (
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.agent_stats} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--rp-border)" />
                      <XAxis dataKey="agent_name" tick={{ fontSize: 10, fill: 'var(--rp-text-muted)' }} stroke="var(--rp-border)" />
                      <YAxis tick={{ fontSize: 11, fill: 'var(--rp-text-muted)' }} stroke="var(--rp-border)" />
                      <Tooltip
                        contentStyle={{ backgroundColor: 'var(--rp-surface)', borderColor: 'var(--rp-border)', color: 'var(--rp-text)', borderRadius: '0.5rem' }}
                      />
                      <Bar dataKey="run_count" name="Runs" fill="#071830" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            {/* Add College Record */}
            <section className="lg:col-span-5 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                Add Verified Institution Record
              </h2>
              <form onSubmit={handleCreateCollege} className="mt-3 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="ac-code" className="block font-medium">Code</label>
                    <input
                      id="ac-code"
                      required
                      value={colCode}
                      onChange={(e) => setColCode(e.target.value)}
                      placeholder="e.g. ANITS"
                      className="mt-1 w-full rounded border border-[#B57E42]/65 bg-[#DFC399] px-2.5 py-1.5 dark:border-[#B57E42]/40 dark:bg-[#071830]"
                    />
                  </div>
                  <div>
                    <label htmlFor="ac-fee" className="block font-medium">Annual Tuition (₹)</label>
                    <input
                      id="ac-fee"
                      type="number"
                      value={colTuition}
                      onChange={(e) => setColTuition(e.target.value)}
                      placeholder="65000"
                      className="mt-1 w-full rounded border border-[#B57E42]/65 bg-[#DFC399] px-2.5 py-1.5 font-mono dark:border-[#B57E42]/40 dark:bg-[#071830]"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="ac-name" className="block font-medium">Institution Name</label>
                  <input
                    id="ac-name"
                    required
                    value={colName}
                    onChange={(e) => setColName(e.target.value)}
                    placeholder="Anil Neerukonda Institute of Technology"
                    className="mt-1 w-full rounded border border-[#B57E42]/65 bg-[#DFC399] px-2.5 py-1.5 dark:border-[#B57E42]/40 dark:bg-[#071830]"
                  />
                </div>
                <div>
                  <label htmlFor="ac-loc" className="block font-medium">Location</label>
                  <input
                    id="ac-loc"
                    required
                    value={colLoc}
                    onChange={(e) => setColLoc(e.target.value)}
                    placeholder="Visakhapatnam"
                    className="mt-1 w-full rounded border border-[#B57E42]/65 bg-[#DFC399] px-2.5 py-1.5 dark:border-[#B57E42]/40 dark:bg-[#071830]"
                  />
                </div>
                <div>
                  <label htmlFor="ac-url" className="block font-medium">Official URL</label>
                  <input
                    id="ac-url"
                    type="url"
                    required
                    value={colUrl}
                    onChange={(e) => setColUrl(e.target.value)}
                    placeholder="https://www.anits.edu.in/"
                    className="mt-1 w-full rounded border border-[#B57E42]/65 bg-[#DFC399] px-2.5 py-1.5 dark:border-[#B57E42]/40 dark:bg-[#071830]"
                  />
                </div>
                {colMsg && <p className="text-[#16794B] font-medium">{colMsg}</p>}
                {colErr && <p className="text-[#B42318] font-medium">{colErr}</p>}
                <button
                  type="submit"
                  className="w-full rounded-md bg-[#071830] py-2 text-xs font-medium text-white hover:bg-[#101F30]"
                >
                  Save College Record
                </button>
              </form>
            </section>
          </div>

          {/* Feedback & Audit Logs */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                User Feedback ({analytics.feedback.length})
              </h2>
              <div className="mt-3 divide-y divide-[#B57E42]/45 text-xs dark:divide-[#B57E42]/30">
                {analytics.feedback.length === 0 ? (
                  <p className="py-3 text-[#273B56] dark:text-[#E9D4B5]">No user feedback submitted yet.</p>
                ) : (
                  analytics.feedback.map((f) => (
                    <div key={f.id} className="flex items-center justify-between py-2.5">
                      <span>
                        <strong className="capitalize">{f.rating}</strong> {f.comment ? `— ${f.comment}` : ''}
                      </span>
                      <span className="font-mono text-[11px] text-[#273B56]">{f.created_at.slice(0, 16)}</span>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-sm font-semibold text-[#071830] dark:text-white">Recent Audit Logs</h2>
              <div className="mt-3 max-h-60 overflow-y-auto divide-y divide-[#B57E42]/45 text-xs dark:divide-[#B57E42]/30">
                {analytics.audit_logs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between py-2">
                    <span>
                      <span className="font-mono font-medium">{log.action}</span> · {log.resource_type}{' '}
                      {log.resource_id ? `#${log.resource_id}` : ''}
                    </span>
                    <span className="font-mono text-[11px] text-[#273B56]">{log.created_at.slice(0, 16)}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
