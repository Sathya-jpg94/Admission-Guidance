import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../services/api';
import type { CourseItem } from '../types/portal';

const COURSE_STREAMS = [
  { id: 'all', label: 'All Streams' },
  { id: 'Engineering', label: 'Engineering' },
  { id: 'Medical – MBBS', label: 'Medical – MBBS' },
  { id: 'Dental – BDS', label: 'Dental – BDS' },
  { id: 'Nursing', label: 'Nursing' },
  { id: 'Allied Health Sciences', label: 'Allied Health Sciences' },
  { id: 'Pharmacy', label: 'Pharmacy' },
  { id: 'Agriculture', label: 'Agriculture' },
  { id: 'Law', label: 'Law' },
  { id: 'Arts – BA', label: 'Arts – BA' },
  { id: 'Science – B.Sc', label: 'Science – B.Sc' },
  { id: 'Commerce – B.Com', label: 'Commerce – B.Com' },
  { id: 'BBA & BCA', label: 'BBA & BCA' },
];

export function CourseAdvisorPage() {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [streamFilter, setStreamFilter] = useState('all');
  const [selectedCode, setSelectedCode] = useState('MBBS');
  const [compareCode, setCompareCode] = useState('CSE');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ courses: CourseItem[] }>('/courses')
      .then((d) => setCourses(d.courses || []))
      .catch(() => setCourses([]))
      .finally(() => setLoading(false));
  }, []);

  const visibleCourses =
    streamFilter === 'all'
      ? courses
      : courses.filter((c) => c.stream.toLowerCase().includes(streamFilter.toLowerCase()));

  const primary =
    visibleCourses.find((c) => c.code === selectedCode) || visibleCourses[0] || courses[0];
  const secondary =
    courses.find((c) => c.code === compareCode && c.code !== primary?.code) ||
    courses.find((c) => c.code !== primary?.code);

  if (loading) {
    return <div className="text-sm text-[#273B56]">Loading multi-stream academic program guides...</div>;
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#071830] dark:text-white">
            All-Stream Course &amp; Career Advisor
          </h1>
          <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
            Explore Medical (MBBS, BDS), Engineering, Pharmacy &amp; Agriculture, Law (BA LL.B), Commerce &amp; Management (BBA, B.Com), and Science (B.Sc CS) programs with required skills, academic rigor, higher education pathways, and multi-year learning roadmaps.
          </p>
        </div>
        <Link
          to={`/assistant?q=${encodeURIComponent(
            primary
              ? `Recommend the best colleges and career roadmap for ${primary.name} (${primary.code}) including fees, direct official links, and campus life.`
              : 'Recommend the best course and college stream for my career goals.'
          )}`}
          className="rounded-md bg-[#071830] px-4 py-2 text-sm font-medium text-white hover:bg-[#101F30] whitespace-nowrap"
        >
          Ask AI About {primary?.short_name || 'Courses'}
        </Link>
      </div>

      {/* Stream Tabs */}
      <div className="flex flex-wrap gap-2 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-2.5 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        {COURSE_STREAMS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              setStreamFilter(s.id);
              const firstInStream =
                s.id === 'all'
                  ? courses[0]
                  : courses.find((c) => c.stream.toLowerCase().includes(s.id.toLowerCase()));
              if (firstInStream) setSelectedCode(firstInStream.code);
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              streamFilter === s.id
                ? 'bg-[#B57E42] text-white'
                : 'bg-[#F4E7D3] text-[#071830] hover:bg-[#CCA36B]/80 dark:bg-[#071830] dark:text-[#F4E7D3]'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Interactive Program Selector */}
      <div className="flex flex-wrap gap-2 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-3 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        {visibleCourses.map((c) => (
          <button
            key={c.code}
            type="button"
            onClick={() => setSelectedCode(c.code)}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              primary?.code === c.code
                ? 'bg-[#071830] text-white'
                : 'bg-[#F4E7D3] text-[#071830] hover:bg-[#CCA36B]/80 dark:bg-[#071830] dark:text-[#F4E7D3]'
            }`}
          >
            {c.short_name} ({c.code})
          </button>
        ))}
      </div>

      {primary && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Primary Program Overview */}
          <div className="lg:col-span-7 space-y-5 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
            <div>
              <p className="text-xs font-mono text-[#8C5C27] dark:text-[#DFC399]">
                {primary.stream} · {primary.degree} · {primary.duration_years} Years · Code {primary.code}
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#071830] dark:text-white">{primary.name}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#071830] dark:text-[#E9D4B5]">
                {primary.description}
              </p>
            </div>

            <div className="border-t border-[#B57E42]/65 pt-4 dark:border-[#B57E42]/40">
              <h3 className="text-sm font-semibold text-[#071830] dark:text-white">Academic Difficulty Considerations</h3>
              <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">{primary.difficulty_notes}</p>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 border-t border-[#B57E42]/65 pt-4 dark:border-[#B57E42]/40">
              <div>
                <h3 className="text-sm font-semibold text-[#071830] dark:text-white">Core Required Skills</h3>
                <ul className="mt-2 list-disc pl-5 space-y-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
                  {primary.required_skills.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#071830] dark:text-white">Career Opportunities</h3>
                <ul className="mt-2 list-disc pl-5 space-y-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
                  {primary.career_paths.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#071830] dark:text-white">Higher Education Pathways</h3>
                <ul className="mt-2 list-disc pl-5 space-y-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
                  {primary.higher_ed.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#071830] dark:text-white">Industry / Clinical Applications</h3>
                <ul className="mt-2 list-disc pl-5 space-y-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
                  {primary.industry_apps.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Learning Roadmap */}
          <div className="lg:col-span-5 rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
            <h3 className="text-base font-semibold text-[#071830] dark:text-white">
              Structured Learning Roadmap ({primary.short_name})
            </h3>
            <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5]">
              Key academic and clinical/project milestones across the {primary.duration_years}-year program.
            </p>
            <ol className="mt-5 space-y-4">
              {primary.roadmap.map((step, i) => (
                <li
                  key={step.phase}
                  className="rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] p-4 dark:border-[#B57E42]/40 dark:bg-[#071830]"
                >
                  <p className="text-xs font-semibold text-[#071830] dark:text-[#DFC399]">
                    0{i + 1}. {step.phase}
                  </p>
                  <p className="mt-1 text-sm text-[#071830] dark:text-[#F4E7D3]">{step.focus}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {/* Side-by-Side Program Comparison */}
      {primary && (
        <section className="rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 dark:border-[#B57E42]/40 dark:bg-[#101F30]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#B57E42]/65 pb-4 dark:border-[#B57E42]/40">
            <h2 className="text-base font-semibold text-[#071830] dark:text-white">
              Compare {primary.short_name} Against Another Program
            </h2>
            <select
              aria-label="Select program to compare"
              value={secondary?.code || ''}
              onChange={(e) => setCompareCode(e.target.value)}
              className="rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-1.5 text-sm dark:border-[#B57E42]/40 dark:bg-[#071830]"
            >
              {courses
                .filter((c) => c.code !== primary.code)
                .map((c) => (
                  <option key={c.code} value={c.code}>
                    [{c.stream}] {c.name} ({c.code})
                  </option>
                ))}
            </select>
          </div>

          {secondary && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F4E7D3] text-xs font-semibold dark:bg-[#071830]">
                  <tr>
                    <th className="px-4 py-2.5 w-44">Dimension</th>
                    <th className="px-4 py-2.5">{primary.name} ({primary.stream})</th>
                    <th className="px-4 py-2.5">{secondary.name} ({secondary.stream})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#B57E42]/45 text-xs dark:divide-[#B57E42]/30">
                  <tr>
                    <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Duration &amp; Degree</td>
                    <td className="px-4 py-3">{primary.degree} · {primary.duration_years} Years</td>
                    <td className="px-4 py-3">{secondary.degree} · {secondary.duration_years} Years</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Focus</td>
                    <td className="px-4 py-3">{primary.description}</td>
                    <td className="px-4 py-3">{secondary.description}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Key Skills</td>
                    <td className="px-4 py-3">{primary.required_skills.join(', ')}</td>
                    <td className="px-4 py-3">{secondary.required_skills.join(', ')}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-medium text-[#273B56] dark:text-[#E9D4B5]">Career Paths</td>
                    <td className="px-4 py-3">{primary.career_paths.join(', ')}</td>
                    <td className="px-4 py-3">{secondary.career_paths.join(', ')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
