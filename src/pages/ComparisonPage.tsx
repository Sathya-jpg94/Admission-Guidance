import React, { useEffect, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { usePortal } from '../context/PortalContext';
import { apiFetch } from '../services/api';
import { formatFeeRange, formatRupees, isSafeHttpUrl, type CollegeSummary } from '../types/portal';

interface ComparedCollege extends CollegeSummary {
  hostel_fee?: number | null;
  latest_closing_rank?: number | null;
  compared_branch?: string;
  branch_cutoffs?: Array<{ academic_year: string; closing_rank: number; round: string }>;
}

export function ComparisonPage() {
  const { compareCodes, setCompareCodes, toggleCompareCode } = usePortal();
  const [allColleges, setAllColleges] = useState<CollegeSummary[]>([]);
  const [compared, setCompared] = useState<ComparedCollege[]>([]);
  const [branch, setBranch] = useState('CSE');
  const [category, setCategory] = useState('OC');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<{ colleges: CollegeSummary[] }>('/colleges')
      .then((d) => setAllColleges(d.colleges || []))
      .catch(() => setAllColleges([]));
  }, []);

  useEffect(() => {
    if (compareCodes.length === 0) {
      setCompared([]);
      return;
    }
    setLoading(true);
    apiFetch<{ colleges: ComparedCollege[] }>('/colleges/compare', {
      method: 'POST',
      body: JSON.stringify({
        college_codes: compareCodes,
        branch,
        category,
      }),
    })
      .then((d) => setCompared(d.colleges || []))
      .catch(() => setCompared([]))
      .finally(() => setLoading(false));
  }, [compareCodes, branch, category]);

  const feeChartData = compared.map((c) => ({
    name: c.short_name,
    Tuition: c.annual_tuition_fee ?? 0,
    Hostel: c.hostel_fee_annual ?? 0,
    Bus: c.bus_fee_annual ?? 0,
  }));

  const cutoffChartData = compared
    .filter((c) => c.latest_closing_rank !== null && c.latest_closing_rank !== undefined)
    .map((c) => ({
      name: c.short_name,
      ClosingRank: c.latest_closing_rank as number,
    }));

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
            College Comparison
          </h1>
          <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
            Compare up to four institutions side-by-side across fees, accreditation, courses, and historical closing ranks. Missing figures are shown explicitly as Unavailable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select program for comparison"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className="rounded-md border border-[#B57E42]/65 bg-[#DFC399] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#101F30]"
          >
            <optgroup label="Medical, Dental, Nursing & Allied">
              <option value="MBBS">Program: MBBS</option>
              <option value="BDS">Program: BDS (Dental)</option>
              <option value="BSC_NURSING">Program: B.Sc Nursing</option>
              <option value="BPT">Program: BPT (Allied Health)</option>
            </optgroup>
            <optgroup label="Engineering">
              <option value="CSE">Branch: CSE</option>
              <option value="CSM">Branch: AI &amp; ML (CSM)</option>
              <option value="CSD">Branch: Data Science</option>
              <option value="IT">Branch: IT</option>
              <option value="ECE">Branch: ECE</option>
              <option value="EEE">Branch: EEE</option>
            </optgroup>
            <optgroup label="Pharmacy, Agriculture, Law & Degree">
              <option value="BPHARM">Program: B.Pharm</option>
              <option value="BSC_AGRI">Program: B.Sc Agriculture</option>
              <option value="BALLB">Program: BA LL.B (Hons)</option>
              <option value="BA">Program: B.A (Arts)</option>
              <option value="BSC_CS">Program: B.Sc (Science)</option>
              <option value="BCOM">Program: B.Com (Commerce)</option>
              <option value="BBA">Program: BBA</option>
              <option value="BCA">Program: BCA</option>
            </optgroup>
          </select>

          <select
            aria-label="Select cutoff category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-md border border-[#B57E42]/65 bg-[#DFC399] px-3 py-2 text-sm dark:border-[#B57E42]/40 dark:bg-[#101F30]"
          >
            <option value="OC">Category: OC</option>
            <option value="EWS">Category: EWS</option>
            <option value="BC-A">Category: BC-A</option>
            <option value="BC-B">Category: BC-B</option>
            <option value="BC-D">Category: BC-D</option>
            <option value="SC">Category: SC</option>
            <option value="ST">Category: ST</option>
          </select>
        </div>
      </div>

      {/* College Picker Bar */}
      <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-4 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="add-compare-select" className="text-xs font-semibold text-[#273B56] dark:text-[#E9D4B5]">
            Selected Colleges ({compareCodes.length}/4):
          </label>
          {compareCodes.map((code) => {
            const match = allColleges.find((c) => c.code === code);
            return (
              <button
                key={code}
                type="button"
                onClick={() => toggleCompareCode(code)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#071830] bg-[#D2B07E]/80 px-2.5 py-1 text-xs font-medium text-[#071830] dark:border-[#B57E42] dark:bg-[#B57E42]/35 dark:text-white"
              >
                {match ? match.short_name : code}
                <X className="h-3 w-3" />
              </button>
            );
          })}

          {compareCodes.length < 4 && (
            <select
              id="add-compare-select"
              value=""
              onChange={(e) => {
                if (e.target.value) toggleCompareCode(e.target.value);
              }}
              className="rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-1.5 text-xs dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              <option value="">+ Add institution to compare...</option>
              {allColleges
                .filter((c) => !compareCodes.includes(c.code))
                .map((c) => (
                  <option key={c.code} value={c.code}>
                    [{c.stream}] {c.short_name} ({c.location})
                  </option>
                ))}
            </select>
          )}

          {compareCodes.length > 0 && (
            <button
              type="button"
              onClick={() => setCompareCodes([])}
              className="ml-auto text-xs font-medium text-[#B42318] hover:underline"
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-8 text-sm text-[#273B56] dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          Loading comparison data...
        </div>
      ) : compared.length === 0 ? (
        <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-8 text-center dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <p className="text-sm font-medium text-[#071830] dark:text-white">
            Select up to four institutions above to compare them side-by-side.
          </p>
        </div>
      ) : (
        <>
          {/* Side-by-Side Comparison Matrix */}
          <div className="overflow-x-auto rounded-lg border border-[#B57E42]/65 bg-[#DFC399] dark:border-[#B57E42]/40 dark:bg-[#101F30]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#B57E42]/65 bg-[#F4E7D3] text-xs font-semibold text-[#071830] dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-white">
                <tr>
                  <th className="w-48 px-4 py-3 text-[#273B56] dark:text-[#E9D4B5]">Attribute</th>
                  {compared.map((c) => (
                    <th key={c.code} className="px-4 py-3 min-w-[200px]">
                      <div>{c.short_name}</div>
                      <div className="font-mono text-[11px] font-normal text-[#273B56] dark:text-[#E9D4B5]">{c.code}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#B57E42]/45 text-xs dark:divide-[#B57E42]/30">
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Location</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3">{c.location}, {c.state}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Institution Type</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3">{c.institution_type}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Accreditation</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3">{c.accreditation}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">NIRF Engineering Rank</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3">{c.nirf_rank || 'Unavailable'}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Annual Tuition (EAPCET / APHERMC GO)</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3 font-mono font-semibold tabular-nums">
                      <div>{formatRupees(c.annual_tuition_fee)}/yr</div>
                      {c.fee_go_number && (
                        <div className="mt-0.5 font-sans text-[10px] font-normal text-[#273B56] dark:text-[#E9D4B5]">
                          {c.fee_go_number}
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Hostel &amp; Mess Fee (Annual)</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3 font-mono tabular-nums">
                      {c.hostel_available
                        ? formatFeeRange(c.hostel_fee_annual, c.hostel_fee_min, c.hostel_fee_max)
                        : 'No Campus Hostel'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">College Bus / Transport Fee (Annual)</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3 font-mono tabular-nums">
                      {c.bus_available
                        ? formatFeeRange(c.bus_fee_annual, c.bus_fee_min, c.bus_fee_max)
                        : 'Residential / No Bus'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">
                    2024–25 Closing Rank ({branch} · {category})
                  </td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3 font-mono font-semibold tabular-nums text-[#071830] dark:text-[#DFC399]">
                      {c.latest_closing_rank ? c.latest_closing_rank.toLocaleString('en-IN') : 'Unavailable'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Reported Avg Package</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3 font-mono tabular-nums">
                      {c.placement_avg_lpa ? `${c.placement_avg_lpa} LPA` : 'Unavailable'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Available Courses</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3">
                      {c.courses && c.courses.length > 0
                        ? c.courses.map((cr) => cr.code).join(', ')
                        : 'Unavailable'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Stream</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3 font-semibold text-[#8C5C27] dark:text-[#DFC399]">{c.stream}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Culturals &amp; Fests</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3">
                      {c.campus_life?.culturals_and_fests ||
                        c.campus_life?.fests ||
                        c.campus_life?.culturals ||
                        'Unavailable'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Sports</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3">{c.campus_life?.sports || 'Unavailable'}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">NCC &amp; NSS</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3">
                      {c.campus_life?.ncc || c.campus_life?.nss
                        ? `NCC: ${c.campus_life?.ncc || 'N/A'} | NSS: ${c.campus_life?.nss || 'N/A'}`
                        : 'Unavailable'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Classes &amp; Schedule</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3">
                      {c.campus_life?.classes_and_academics || c.campus_life?.classes || 'Unavailable'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Official Website</td>
                  {compared.map((c) => (
                    <td key={c.code} className="px-4 py-3">
                      {isSafeHttpUrl(c.official_url) ? (
                        <a
                          href={c.official_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#071830] hover:underline"
                        >
                          Open Portal <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        'Unavailable'
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Interactive Recharts Analytics */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                Annual Tuition vs Hostel vs Bus Fee Comparison (₹)
              </h2>
              <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                Verified APHERMC annual tuition alongside separate hostel and college bus/transport slabs.
              </p>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={feeChartData} margin={{ top: 10, right: 16, left: 8, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--rp-border)" />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--rp-text-muted)' }} stroke="var(--rp-border)" />
                    <YAxis tick={{ fontSize: 12, fill: 'var(--rp-text-muted)' }} stroke="var(--rp-border)" tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                    <Tooltip
                      contentStyle={{ backgroundColor: 'var(--rp-surface)', borderColor: 'var(--rp-border)', color: 'var(--rp-text)', borderRadius: '0.5rem' }}
                      formatter={(val) => `₹${Number(val ?? 0).toLocaleString('en-IN')}`}
                    />
                    <Legend />
                    <Bar dataKey="Tuition" fill="#071830" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Hostel" fill="#B57E42" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Bus" fill="#1B3B66" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
              <h2 className="text-sm font-semibold text-[#071830] dark:text-white">
                Historical Closing Rank ({branch} · {category} · 2024–25)
              </h2>
              <p className="mt-0.5 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                Lower numerical closing rank indicates higher historical competition.
              </p>
              {cutoffChartData.length === 0 ? (
                <div className="mt-8 text-center text-xs text-[#273B56] dark:text-[#E9D4B5]">
                  No historical cutoff data available for {branch} ({category}) across the selected colleges.
                </div>
              ) : (
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={cutoffChartData} margin={{ top: 10, right: 16, left: 8, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--rp-border)" />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--rp-text-muted)' }} stroke="var(--rp-border)" />
                      <YAxis tick={{ fontSize: 12, fill: 'var(--rp-text-muted)' }} stroke="var(--rp-border)" />
                      <Tooltip
                        contentStyle={{ backgroundColor: 'var(--rp-surface)', borderColor: 'var(--rp-border)', color: 'var(--rp-text)', borderRadius: '0.5rem' }}
                        formatter={(val) => `Rank ${Number(val ?? 0).toLocaleString('en-IN')}`}
                      />
                      <Bar dataKey="ClosingRank" name="Closing Rank" fill="#1B3B66" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
