import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  ExternalLink,
  FileText,
  Info,
  Layers,
  ListChecks,
  ShieldAlert,
  Table2,
} from 'lucide-react';
import type { GenUiBlock } from '../../shared/genuiSchema';
import { isSafeHttpUrl } from '../types/portal';
import { MermaidDiagram } from './MermaidDiagram';

const DEFAULT_COLORS = ['#071830', '#B57E42', '#1B3B66', '#8C5C27', '#2D527C', '#D4A56A'];

interface GenUiRendererProps {
  block: GenUiBlock;
  isDark?: boolean;
}

const InteractiveCalculatorWidget: React.FC<{
  block: Extract<GenUiBlock, { type: 'calculator' }>;
  isDark: boolean;
}> = ({ block, isDark }) => {
  const [a, setA] = useState<number>(Number(block.defaults?.a ?? 2));
  const [b, setB] = useState<number>(Number(block.defaults?.b ?? -5));
  const [c, setC] = useState<number>(Number(block.defaults?.c ?? 3));

  const [principal, setPrincipal] = useState<number>(Number(block.defaults?.principal ?? 500000));
  const [rate, setRate] = useState<number>(Number(block.defaults?.rate ?? 9.5));
  const [years, setYears] = useState<number>(Number(block.defaults?.years ?? 5));

  const [percent, setPercent] = useState<number>(Number(block.defaults?.percent ?? 18));
  const [base, setBase] = useState<number>(Number(block.defaults?.base ?? 10000));

  const [statsInput, setStatsInput] = useState<string>(
    String(block.defaults?.values ?? '12, 18, 25, 31, 42, 48')
  );

  const quadraticResult = useMemo(() => {
    if (a === 0) return { disc: null, label: 'Coefficient a must be non-zero for a quadratic equation.' };
    const disc = b * b - 4 * a * c;
    if (disc > 0) {
      const x1 = (-b + Math.sqrt(disc)) / (2 * a);
      const x2 = (-b - Math.sqrt(disc)) / (2 * a);
      return {
        disc,
        label: `Two distinct real roots: x₁ = ${Number(x1.toFixed(4))}, x₂ = ${Number(x2.toFixed(4))}`,
      };
    }
    if (disc === 0) {
      const x = -b / (2 * a);
      return { disc, label: `One repeated real root: x = ${Number(x.toFixed(4))}` };
    }
    const real = Number((-b / (2 * a)).toFixed(4));
    const imag = Number((Math.sqrt(-disc) / Math.abs(2 * a)).toFixed(4));
    return { disc, label: `Complex conjugate roots: x = ${real} ± ${imag}i` };
  }, [a, b, c]);

  const financeResult = useMemo(() => {
    if (block.mode === 'emi') {
      const r = rate / 12 / 100;
      const n = Math.max(1, years * 12);
      const emi = r === 0 ? principal / n : (principal * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
      const total = emi * n;
      return { primary: Math.round(emi), total: Math.round(total), interest: Math.round(total - principal) };
    }
    const amount = principal * Math.pow(1 + rate / 100, years);
    return { primary: Math.round(amount), total: Math.round(amount), interest: Math.round(amount - principal) };
  }, [block.mode, principal, rate, years]);

  const statsResult = useMemo(() => {
    const nums = statsInput
      .split(/[\s,]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    if (nums.length === 0) return null;
    const sorted = [...nums].sort((x, y) => x - y);
    const sum = nums.reduce((acc, v) => acc + v, 0);
    const mean = sum / nums.length;
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    const variance = nums.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / nums.length;
    return {
      count: nums.length,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      mean: Number(mean.toFixed(3)),
      median: Number(median.toFixed(3)),
      stdDev: Number(Math.sqrt(variance).toFixed(3)),
    };
  }, [statsInput]);

  const inputClass = `w-full px-3 py-1.5 rounded-lg text-sm border outline-none transition-colors ${
    isDark
      ? 'bg-[#071830] border-[#B57E42]/40 text-[#F4E7D3] focus:border-[#B57E42]'
      : 'bg-[#DFC399] border-[#B57E42]/65 text-[#071830] focus:border-[#071830]'
  }`;

  return (
    <div
      className={`my-4 rounded-2xl border p-4 ${
        isDark ? 'border-[#B57E42]/40 bg-[#101F30] text-[#F4E7D3]' : 'border-[#B57E42]/65 bg-[#DFC399] text-[#071830]'
      }`}
    >
      <div className="flex items-center gap-2 mb-3">
        <Calculator className="w-4 h-4 text-[#071830] dark:text-[#DFC399] shrink-0" />
        <div>
          <div className="text-sm font-semibold">{block.title}</div>
          {block.subtitle && <div className="text-xs text-[#273B56] dark:text-[#E9D4B5]">{block.subtitle}</div>}
        </div>
      </div>

      {block.mode === 'quadratic' && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2.5">
            <label className="text-xs font-medium space-y-1">
              <span>a (x²)</span>
              <input type="number" step="any" value={a} onChange={(e) => setA(Number(e.target.value))} className={inputClass} />
            </label>
            <label className="text-xs font-medium space-y-1">
              <span>b (x)</span>
              <input type="number" step="any" value={b} onChange={(e) => setB(Number(e.target.value))} className={inputClass} />
            </label>
            <label className="text-xs font-medium space-y-1">
              <span>c (const)</span>
              <input type="number" step="any" value={c} onChange={(e) => setC(Number(e.target.value))} className={inputClass} />
            </label>
          </div>
          <div
            className={`rounded-xl px-3.5 py-2.5 text-sm border ${
              isDark ? 'bg-[#071830] border-[#B57E42]/40' : 'bg-[#F4E7D3] border-[#B57E42]/65'
            }`}
          >
            {quadraticResult.disc !== null && (
              <div className="text-xs text-[#273B56] dark:text-[#E9D4B5] mb-1">
                Discriminant Δ = b² − 4ac = <strong className="text-[#071830] dark:text-[#DFC399]">{Number(quadraticResult.disc.toFixed(4))}</strong>
              </div>
            )}
            <div className="font-semibold">{quadraticResult.label}</div>
          </div>
        </div>
      )}

      {(block.mode === 'emi' || block.mode === 'compound_interest') && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2.5">
            <label className="text-xs font-medium space-y-1">
              <span>Principal</span>
              <input type="number" value={principal} onChange={(e) => setPrincipal(Number(e.target.value))} className={inputClass} />
            </label>
            <label className="text-xs font-medium space-y-1">
              <span>Annual Rate (%)</span>
              <input type="number" step="0.1" value={rate} onChange={(e) => setRate(Number(e.target.value))} className={inputClass} />
            </label>
            <label className="text-xs font-medium space-y-1">
              <span>Years</span>
              <input type="number" min={1} value={years} onChange={(e) => setYears(Math.max(1, Number(e.target.value)))} className={inputClass} />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className={`rounded-xl p-2.5 border ${isDark ? 'bg-[#071830] border-[#B57E42]/40' : 'bg-[#F4E7D3] border-[#B57E42]/65'}`}>
              <div className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
                {block.mode === 'emi' ? 'Monthly EMI' : 'Maturity Amount'}
              </div>
              <div className="text-sm font-bold text-[#071830] dark:text-[#DFC399]">{financeResult.primary.toLocaleString('en-IN')}</div>
            </div>
            <div className={`rounded-xl p-2.5 border ${isDark ? 'bg-[#071830] border-[#B57E42]/40' : 'bg-[#F4E7D3] border-[#B57E42]/65'}`}>
              <div className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">Total Interest</div>
              <div className="text-sm font-bold">{financeResult.interest.toLocaleString('en-IN')}</div>
            </div>
            <div className={`rounded-xl p-2.5 border ${isDark ? 'bg-[#071830] border-[#B57E42]/40' : 'bg-[#F4E7D3] border-[#B57E42]/65'}`}>
              <div className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">Total Value</div>
              <div className="text-sm font-bold">{financeResult.total.toLocaleString('en-IN')}</div>
            </div>
          </div>
        </div>
      )}

      {block.mode === 'percentage' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <label className="text-xs font-medium space-y-1">
              <span>Percentage (%)</span>
              <input type="number" step="any" value={percent} onChange={(e) => setPercent(Number(e.target.value))} className={inputClass} />
            </label>
            <label className="text-xs font-medium space-y-1">
              <span>Base Value</span>
              <input type="number" step="any" value={base} onChange={(e) => setBase(Number(e.target.value))} className={inputClass} />
            </label>
          </div>
          <div className={`rounded-xl px-3.5 py-2.5 text-sm border ${isDark ? 'bg-[#071830] border-[#B57E42]/40' : 'bg-[#F4E7D3] border-[#B57E42]/65'}`}>
            {percent}% of {base.toLocaleString('en-IN')} ={' '}
            <strong className="text-[#071830] dark:text-[#DFC399]">{Number(((percent / 100) * base).toFixed(4)).toLocaleString('en-IN')}</strong>
          </div>
        </div>
      )}

      {block.mode === 'statistics' && (
        <div className="space-y-3">
          <input
            type="text"
            value={statsInput}
            onChange={(e) => setStatsInput(e.target.value)}
            placeholder="Enter numbers separated by commas..."
            className={inputClass}
          />
          {statsResult && (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs">
              {[
                ['Count', statsResult.count],
                ['Min', statsResult.min],
                ['Max', statsResult.max],
                ['Mean', statsResult.mean],
                ['Median', statsResult.median],
                ['Std Dev', statsResult.stdDev],
              ].map(([k, v]) => (
                <div key={String(k)} className={`rounded-lg p-2 border ${isDark ? 'bg-[#071830] border-[#B57E42]/40' : 'bg-[#F4E7D3] border-[#B57E42]/65'}`}>
                  <div className="text-[10px] text-[#273B56] dark:text-[#E9D4B5]">{k}</div>
                  <div className="font-bold mt-0.5">{v}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const GenUiRenderer: React.FC<GenUiRendererProps> = ({ block, isDark = false }) => {
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});
  const [openAccordions, setOpenAccordions] = useState<Record<number, boolean>>(() => {
    if (block.type !== 'expandable') return {};
    const init: Record<number, boolean> = {};
    block.sections.forEach((sec, idx) => {
      if (sec.defaultOpen) init[idx] = true;
    });
    return init;
  });

  const cardBase = isDark
    ? 'border-[#B57E42]/40 bg-[#101F30] text-[#F4E7D3]'
    : 'border-[#B57E42]/65 bg-[#DFC399] text-[#071830]';

  if (block.type === 'diagram') {
    return (
      <MermaidDiagram
        code={block.code}
        title={block.title}
        subtitle={block.subtitle}
        caption={block.caption}
        isDark={isDark}
      />
    );
  }

  if (block.type === 'calculator') {
    return <InteractiveCalculatorWidget block={block} isDark={isDark} />;
  }

  if (block.type === 'chart') {
    const axisStroke = isDark ? '#E9D4B5' : '#273B56';
    const gridStroke = isDark ? '#1B3252' : '#C8A26B';
    const tooltipStyle = isDark
      ? { backgroundColor: '#071830', border: '1px solid #B57E42', borderRadius: '12px', color: '#F4E7D3', fontSize: '12px' }
      : { backgroundColor: '#F4E7D3', border: '1px solid #B57E42', borderRadius: '12px', color: '#071830', fontSize: '12px' };

    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className={`my-4 rounded-2xl border p-4 ${cardBase}`}
      >
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#071830] dark:text-[#DFC399] shrink-0" />
            <div>
              <h4 className="text-sm font-semibold">{block.title}</h4>
              {block.subtitle && <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">{block.subtitle}</p>}
            </div>
          </div>
          {block.unit && (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#D2B07E]/80 dark:bg-[#1B3252] text-[#071830] dark:text-[#E9D4B5]">
              {block.unit}
            </span>
          )}
        </div>

        <div className="h-[290px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {block.chartType === 'bar' ? (
              <BarChart data={block.data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey={block.xKey} stroke={axisStroke} fontSize={11} />
                <YAxis stroke={axisStroke} fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {block.series.map((s, idx) => (
                  <Bar
                    key={s.key}
                    dataKey={s.key}
                    name={s.label}
                    fill={s.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}
                    radius={[6, 6, 0, 0]}
                  />
                ))}
              </BarChart>
            ) : block.chartType === 'line' ? (
              <LineChart data={block.data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey={block.xKey} stroke={axisStroke} fontSize={11} />
                <YAxis stroke={axisStroke} fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {block.series.map((s, idx) => (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label}
                    stroke={s.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length]}
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                  />
                ))}
              </LineChart>
            ) : block.chartType === 'area' ? (
              <AreaChart data={block.data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey={block.xKey} stroke={axisStroke} fontSize={11} />
                <YAxis stroke={axisStroke} fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {block.series.map((s, idx) => {
                  const color = s.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length];
                  return (
                    <Area
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.label}
                      stroke={color}
                      fill={color}
                      fillOpacity={0.2}
                      strokeWidth={2}
                    />
                  );
                })}
              </AreaChart>
            ) : (
              <PieChart>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Pie
                  data={block.data}
                  dataKey={block.series[0]?.key || 'value'}
                  nameKey={block.xKey}
                  cx="50%"
                  cy="50%"
                  outerRadius={96}
                  innerRadius={44}
                  paddingAngle={2}
                >
                  {block.data.map((_, idx) => (
                    <Cell key={idx} fill={DEFAULT_COLORS[idx % DEFAULT_COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            )}
          </ResponsiveContainer>
        </div>

        {block.caption && (
          <p className="mt-2 text-[11px] text-slate-500 dark:text-[#E9D4B5]/75">{block.caption}</p>
        )}
      </motion.div>
    );
  }

  if (block.type === 'comparison_table') {
    return (
      <div className={`my-4 rounded-2xl border overflow-hidden ${cardBase}`}>
        <div className="px-4 py-3 border-b border-[#B57E42]/65 dark:border-[#B57E42]/40 flex items-center gap-2">
          <Table2 className="w-4 h-4 text-[#071830] dark:text-[#DFC399] shrink-0" />
          <div>
            <h4 className="text-sm font-semibold">{block.title}</h4>
            {block.subtitle && <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">{block.subtitle}</p>}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className={isDark ? 'bg-[#071830] text-[#E9D4B5]' : 'bg-[#F4E7D3] text-[#071830]'}>
                {block.columns.map((col, idx) => (
                  <th key={idx} className="px-4 py-2.5 text-xs font-semibold border-b border-[#B57E42]/65 dark:border-[#B57E42]/40">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className={`border-b last:border-b-0 border-[#B57E42]/45/80 dark:border-[#1B3252] ${
                    row.highlight ? (isDark ? 'bg-[#071830]/25' : 'bg-[#D2B07E]/50') : ''
                  }`}
                >
                  <td className="px-4 py-2.5 font-medium whitespace-nowrap">{row.label}</td>
                  {row.values.map((val, cIdx) => (
                    <td key={cIdx} className="px-4 py-2.5 text-[#1B3252] dark:text-[#E9D4B5]">
                      {String(val)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {block.footnote && (
          <div className="px-4 py-2 text-[11px] text-[#273B56] dark:text-[#E9D4B5] border-t border-[#B57E42]/65 dark:border-[#B57E42]/40">
            {block.footnote}
          </div>
        )}
      </div>
    );
  }

  if (block.type === 'timeline') {
    const completedCount = Object.values(checkedItems).filter(Boolean).length;
    return (
      <div className={`my-4 rounded-2xl border p-4 ${cardBase}`}>
        <div className="flex items-start justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-[#071830] dark:text-[#DFC399] shrink-0" />
            <div>
              <h4 className="text-sm font-semibold">{block.title}</h4>
              {block.subtitle && <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">{block.subtitle}</p>}
            </div>
          </div>
          {block.interactiveChecklist && (
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#D2B07E] text-[#071830] dark:bg-[#B57E42]/35 dark:text-[#DFC399]">
              {completedCount}/{block.items.length} completed
            </span>
          )}
        </div>
        <div className="space-y-3 relative before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-[#B57E42]/60 dark:before:bg-[#B57E42]/40">
          {block.items.map((item, idx) => {
            const done = Boolean(checkedItems[idx]);
            return (
              <div key={idx} className="relative pl-8">
                <button
                  type="button"
                  onClick={() =>
                    block.interactiveChecklist &&
                    setCheckedItems((prev) => ({ ...prev, [idx]: !prev[idx] }))
                  }
                  className={`absolute left-0 top-0.5 w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                    done
                      ? 'text-emerald-600 bg-emerald-500/15 dark:text-emerald-400'
                      : 'text-[#071830] dark:text-[#DFC399] bg-[#DFC399] dark:bg-[#071830] border border-[#B57E42]/65 dark:border-[#B57E42]/40'
                  } ${block.interactiveChecklist ? 'cursor-pointer hover:scale-105' : 'cursor-default'}`}
                  title={block.interactiveChecklist ? 'Toggle milestone completion' : undefined}
                >
                  {done ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-3 h-3" />}
                </button>
                <div className={`transition-opacity ${done ? 'opacity-60' : 'opacity-100'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8C5C27] dark:text-[#DFC399]">
                      {item.period}
                    </span>
                    <span className={`text-sm font-semibold ${done ? 'line-through' : ''}`}>{item.title}</span>
                  </div>
                  <p className="text-xs text-[#273B56] dark:text-[#E9D4B5] mt-0.5 leading-relaxed">{item.description}</p>
                  {item.tags && item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {item.tags.map((t, tIdx) => (
                        <span
                          key={tIdx}
                          className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#D2B07E]/80 dark:bg-[#1B3252] text-[#071830] dark:text-[#E9D4B5]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (block.type === 'steps') {
    return (
      <div className={`my-4 rounded-2xl border p-4 ${cardBase}`}>
        <div className="flex items-center gap-2 mb-3">
          <Layers className="w-4 h-4 text-[#071830] dark:text-[#DFC399] shrink-0" />
          <div>
            <h4 className="text-sm font-semibold">{block.title}</h4>
            {block.subtitle && <p className="text-xs text-[#273B56] dark:text-[#E9D4B5]">{block.subtitle}</p>}
          </div>
        </div>
        <div className="space-y-2.5">
          {block.steps.map((st, idx) => (
            <div
              key={idx}
              className={`rounded-xl border p-3 ${
                isDark ? 'border-[#B57E42]/40 bg-[#071830]' : 'border-[#B57E42]/65 bg-[#F4E7D3]'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span className="w-5 h-5 rounded-full bg-[#D2B07E] text-[#071830] dark:bg-[#B57E42]/40 dark:text-[#DFC399] text-xs flex items-center justify-center shrink-0">
                  {st.stepNumber ?? idx + 1}
                </span>
                <span>{st.title}</span>
              </div>
              <p className="text-xs text-[#273B56] dark:text-[#E9D4B5] mt-1.5 leading-relaxed">{st.detail}</p>
              {st.code && (
                <pre className="mt-2 p-2.5 rounded-lg bg-[#071830] text-[#F4E7D3] text-xs font-mono overflow-x-auto">
                  <code>{st.code}</code>
                </pre>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (block.type === 'notice') {
    const styles = {
      info: {
        wrap: isDark ? 'border-[#B57E42]/35 bg-[#1B3252]/70 text-[#F4E7D3]' : 'border-[#B57E42]/65 bg-[#F4E7D3] text-[#071830]',
        icon: <Info className="w-4 h-4 text-[#071830] dark:text-[#DFC399] shrink-0 mt-0.5" />,
      },
      warning: {
        wrap: isDark ? 'border-amber-500/35 bg-amber-950/35 text-amber-100' : 'border-amber-200 bg-amber-50 text-amber-950',
        icon: <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />,
      },
      limitation: {
        wrap: isDark ? 'border-amber-500/40 bg-amber-950/30 text-amber-100' : 'border-amber-200 bg-amber-50/90 text-amber-950',
        icon: <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />,
      },
      success: {
        wrap: isDark ? 'border-emerald-500/35 bg-emerald-950/35 text-emerald-100' : 'border-emerald-200 bg-emerald-50 text-emerald-950',
        icon: <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />,
      },
    }[block.variant];

    return (
      <div className={`my-3 rounded-xl border px-3.5 py-3 flex items-start gap-2.5 text-sm ${styles.wrap}`}>
        {styles.icon}
        <div>
          <div className="font-semibold text-xs">{block.title}</div>
          <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{block.body}</p>
        </div>
      </div>
    );
  }

  if (block.type === 'expandable') {
    return (
      <div className={`my-4 rounded-2xl border overflow-hidden ${cardBase}`}>
        <div className="px-4 py-3 border-b border-[#B57E42]/65 dark:border-[#B57E42]/40">
          <div className="text-sm font-semibold">{block.title}</div>
          {block.summary && <p className="text-xs text-[#273B56] dark:text-[#E9D4B5] mt-0.5">{block.summary}</p>}
        </div>
        <div className="divide-y divide-[#B57E42]/45 dark:divide-[#B57E42]/30">
          {block.sections.map((sec, idx) => {
            const open = Boolean(openAccordions[idx]);
            return (
              <div key={idx}>
                <button
                  type="button"
                  onClick={() => setOpenAccordions((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-left text-xs font-semibold hover:bg-[#E9D4B5] dark:hover:bg-[#1B3252] transition-colors"
                >
                  <span>{sec.heading}</span>
                  {open ? <ChevronDown className="w-4 h-4 text-[#8C5C27] dark:text-[#8C5C27]" /> : <ChevronRight className="w-4 h-4 text-[#8C5C27] dark:text-[#8C5C27]" />}
                </button>
                {open && (
                  <div className="px-4 pb-3 text-xs text-[#273B56] dark:text-[#E9D4B5] leading-relaxed whitespace-pre-wrap">
                    {sec.content}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (block.type === 'portal_cards') {
    return (
      <div className="my-4 space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#8C5C27] dark:text-[#8C5C27]">
          {block.title}
        </div>
        <div className="grid sm:grid-cols-2 gap-2.5">
          {block.items.map((item, idx) => (
            <div key={idx} className={`rounded-xl border p-3 flex flex-col justify-between gap-2 ${cardBase}`}>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{item.name}</span>
                  {item.badge && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#D2B07E] text-[#071830] dark:bg-[#B57E42]/35 dark:text-[#DFC399]">
                      {item.badge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#273B56] dark:text-[#E9D4B5] mt-1">{item.description}</p>
              </div>
              {isSafeHttpUrl(item.url) && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#071830] dark:text-[#DFC399] hover:underline"
                >
                  Open Official Portal
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (block.type === 'file_preview') {
    return (
      <div className={`my-3 rounded-xl border p-3.5 ${cardBase}`}>
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#D2B07E] text-[#071830] dark:bg-[#B57E42]/35 dark:text-[#DFC399] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">{block.filename}</div>
            <div className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
              {block.fileType || 'Document'} {block.sizeLabel ? `· ${block.sizeLabel}` : ''}
            </div>
          </div>
        </div>
        <p className="text-xs text-[#273B56] dark:text-[#E9D4B5] mt-2 leading-relaxed">{block.summary}</p>
        {block.highlights && block.highlights.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs text-[#273B56] dark:text-[#E9D4B5] list-disc pl-4">
            {block.highlights.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return null;
};
