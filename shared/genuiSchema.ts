/**
 * Reconstructed shared GenUI contract for ResearchPilot AI.
 * Matches the frontend renderer and backend tool/quality-validator interfaces.
 */
type Scalar = string | number | boolean | null;
type Titled = { title: string; subtitle?: string };
export type GenUiBlock =
  | (Titled & { type: 'diagram'; code: string; caption?: string })
  | (Titled & { type: 'calculator'; mode: 'quadratic' | 'emi' | 'compound_interest' | 'percentage' | 'statistics'; defaults?: Record<string, string | number> })
  | (Titled & { type: 'chart'; chartType: 'bar' | 'line' | 'area' | 'pie'; xKey: string; series: { key: string; label: string; color?: string }[]; data: Record<string, Scalar>[]; unit?: string; caption?: string })
  | (Titled & { type: 'comparison_table'; columns: string[]; rows: { label: string; values: Scalar[]; highlight?: boolean }[]; footnote?: string })
  | (Titled & { type: 'timeline'; interactiveChecklist?: boolean; items: { period: string; title: string; description: string; tags?: string[] }[] })
  | (Titled & { type: 'steps'; steps: { stepNumber?: number; title: string; detail: string; code?: string }[] })
  | (Titled & { type: 'notice'; variant: 'info' | 'warning' | 'success' | 'limitation'; body: string })
  | (Titled & { type: 'expandable'; summary?: string; sections: { heading: string; content: string; defaultOpen?: boolean }[] })
  | (Titled & { type: 'portal_cards'; items: { name: string; description: string; url: string; badge?: string }[] })
  | { type: 'file_preview'; filename: string; fileType?: string; sizeLabel?: string; summary: string; highlights?: string[] };

export type ResponseSegment =
  | { kind: 'markdown'; content: string }
  | { kind: 'genui'; block: GenUiBlock }
  | { kind: 'streaming_block'; label: string };

const obj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const scalar = (v: unknown): v is Scalar => v === null || str(v) || num(v) || bool(v);
const opt = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const arr = (v: unknown, check: (v: unknown) => boolean) => Array.isArray(v) && v.every(check);
const nonempty = (v: unknown, check: (v: unknown) => boolean) => Array.isArray(v) && v.length > 0 && v.every(check);
const oneOf = (v: unknown, values: string[]) => str(v) && values.includes(v);
const strings = (v: unknown) => arr(v, str);
const url = (v: unknown) => {
  if (!str(v)) return false;
  try { return ['http:', 'https:'].includes(new URL(v).protocol); } catch { return false; }
};

export function isGenUiBlock(v: unknown): v is GenUiBlock {
  if (!obj(v)) return false;
  if (v.type === 'file_preview') {
    return str(v.filename) && str(v.summary) && opt(v.fileType, str) &&
      opt(v.sizeLabel, str) && opt(v.highlights, strings);
  }
  if (!str(v.title) || !opt(v.subtitle, str)) return false;
  switch (v.type) {
    case 'diagram':
      return str(v.code) && opt(v.caption, str);
    case 'calculator':
      return oneOf(v.mode, ['quadratic', 'emi', 'compound_interest', 'percentage', 'statistics']) &&
        opt(v.defaults, d => obj(d) && Object.values(d).every(x => str(x) || num(x)));
    case 'chart':
      return oneOf(v.chartType, ['bar', 'line', 'area', 'pie']) && str(v.xKey) &&
        nonempty(v.series, s => obj(s) && str(s.key) && str(s.label) && opt(s.color, str)) &&
        arr(v.data, d => obj(d) && Object.values(d).every(scalar)) &&
        opt(v.unit, str) && opt(v.caption, str);
    case 'comparison_table':
      return nonempty(v.columns, str) && arr(v.rows, r => obj(r) && str(r.label) &&
        arr(r.values, scalar) && opt(r.highlight, bool)) && opt(v.footnote, str);
    case 'timeline':
      return opt(v.interactiveChecklist, bool) && arr(v.items, i => obj(i) && str(i.period) &&
        str(i.title) && str(i.description) && opt(i.tags, strings));
    case 'steps':
      return arr(v.steps, s => obj(s) && str(s.title) && str(s.detail) &&
        opt(s.stepNumber, num) && opt(s.code, str));
    case 'notice':
      return oneOf(v.variant, ['info', 'warning', 'success', 'limitation']) && str(v.body);
    case 'expandable':
      return opt(v.summary, str) && arr(v.sections, s => obj(s) && str(s.heading) &&
        str(s.content) && opt(s.defaultOpen, bool));
    case 'portal_cards':
      return arr(v.items, i => obj(i) && str(i.name) && str(i.description) &&
        url(i.url) && opt(i.badge, str));
    default:
      return false;
  }
}

type Fence = { start: number; end: number; body: string; closed: boolean };
/** Find genui fences, ignoring examples inside other Markdown code fences. */
function findGenUiFences(content: string): Fence[] {
  const result: Fence[] = [];
  const linePattern = /[^\n]*\n|[^\n]+$/g;
  let active: { start: number; bodyStart: number; marker: string; length: number; genui: boolean } | undefined;
  for (const m of content.matchAll(linePattern)) {
    const line = m[0].replace(/\r?\n$/, '');
    const offset = m.index!;
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!fence) continue;
    const marker = fence[1][0];
    const tail = fence[2].trim();
    if (active) {
      if (marker === active.marker && fence[1].length >= active.length && tail === '') {
        if (active.genui) result.push({ start: active.start, end: offset + m[0].length,
          body: content.slice(active.bodyStart, offset), closed: true });
        active = undefined;
      }
    } else {
      active = { start: offset, bodyStart: offset + m[0].length,
        marker, length: fence[1].length, genui: tail.toLowerCase() === 'genui' };
    }
  }
  if (active?.genui) result.push({ start: active.start, end: content.length,
    body: content.slice(active.bodyStart), closed: false });
  return result;
}

function decode(fence: Fence): GenUiBlock | undefined {
  if (!fence.closed) return undefined;
  try {
    const value: unknown = JSON.parse(fence.body);
    return isGenUiBlock(value) ? value : undefined;
  } catch { return undefined; }
}

export function extractValidatedGenUiBlocks(content: string): { blocks: GenUiBlock[]; invalidCount: number } {
  const blocks: GenUiBlock[] = [];
  let invalidCount = 0;
  for (const fence of findGenUiFences(content)) {
    const block = decode(fence);
    if (block) blocks.push(block);
    else invalidCount++;
  }
  return { blocks, invalidCount };
}

export function stripInvalidGenUiBlocks(content: string): string {
  let result = '';
  let cursor = 0;
  for (const fence of findGenUiFences(content)) {
    if (decode(fence)) continue;
    result += content.slice(cursor, fence.start);
    cursor = fence.end;
  }
  return result + content.slice(cursor);
}

export function parseResponseSegments(content: string, options: { isStreaming?: boolean } = {}): ResponseSegment[] {
  const segments: ResponseSegment[] = [];
  let cursor = 0;
  const markdown = (value: string) => {
    if (value.trim()) segments.push({ kind: 'markdown', content: value });
  };
  for (const fence of findGenUiFences(content)) {
    markdown(content.slice(cursor, fence.start));
    const block = decode(fence);
    if (block) segments.push({ kind: 'genui', block });
    else if (!fence.closed && options.isStreaming) {
      segments.push({ kind: 'streaming_block', label: 'Preparing interactive response…' });
    }
    cursor = fence.end;
  }
  markdown(content.slice(cursor));
  return segments;
}
