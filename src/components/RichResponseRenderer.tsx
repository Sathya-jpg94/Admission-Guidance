import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Check, Copy, ExternalLink, Sparkles } from 'lucide-react';
import { parseResponseSegments, type GenUiBlock } from '../../shared/genuiSchema';
import { isSafeHttpUrl } from '../types/portal';
import { GenUiRenderer } from './GenUiRenderer';
import { MermaidDiagram } from './MermaidDiagram';

interface RichResponseRendererProps {
  content: string;
  attachedBlocks?: GenUiBlock[];
  isDark?: boolean;
  isStreaming?: boolean;
  compact?: boolean;
}

const CodeBlockWithCopy: React.FC<{
  language: string;
  code: string;
  isDark: boolean;
}> = ({ language, code, isDark }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <div
      className={`my-4 rounded-xl border overflow-hidden ${
        isDark ? 'border-[#B57E42]/40 bg-[#071830]' : 'border-[#B57E42]/65 bg-[#F4E7D3]'
      }`}
    >
      <div
        className={`flex items-center justify-between px-3.5 py-2 text-xs border-b ${
          isDark
            ? 'border-[#B57E42]/40 bg-[#101F30] text-[#E9D4B5]'
            : 'border-[#B57E42]/65 bg-[#D2B07E]/65 text-[#071830]'
        }`}
      >
        <span className="font-mono font-semibold uppercase tracking-wide text-[11px]">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
            isDark
              ? 'hover:bg-[#1B3252] text-[#E9D4B5]'
              : 'hover:bg-[#C8A26B]/70 text-[#071830]'
          }`}
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copied' : 'Copy code'}
        </button>
      </div>
      <SyntaxHighlighter
        language={language || 'text'}
        style={isDark ? oneDark : oneLight}
        customStyle={{
          margin: 0,
          padding: '14px 16px',
          fontSize: '13.5px',
          lineHeight: '1.6',
          background: 'transparent',
        }}
        wrapLongLines={false}
      >
        {code}
      </SyntaxHighlighter>
    </div>
  );
};

export const RichResponseRenderer: React.FC<RichResponseRendererProps> = ({
  content,
  attachedBlocks,
  isDark = false,
  isStreaming = false,
  compact = false,
}) => {
  const segments = useMemo(
    () => parseResponseSegments(content, { isStreaming }),
    [content, isStreaming]
  );

  // Deduplicate attached tool GenUI blocks against any inline blocks already rendered in Markdown
  const extraBlocks = useMemo(() => {
    if (!attachedBlocks || attachedBlocks.length === 0) return [];
    const inlineKeys = new Set(
      segments
        .filter((s): s is Extract<typeof s, { kind: 'genui' }> => s.kind === 'genui')
        .map((s) => `${s.block.type}:${'title' in s.block ? s.block.title : 'filename' in s.block ? s.block.filename : ''}`)
    );
    return attachedBlocks.filter((b) => {
      const k = `${b.type}:${'title' in b ? b.title : 'filename' in b ? b.filename : ''}`;
      return !inlineKeys.has(k);
    });
  }, [attachedBlocks, segments]);

  return (
    <div
      className={`rp-reading-surface ${
        compact ? 'text-[14.5px] leading-[1.68]' : 'text-[16px] leading-[1.74]'
      } text-[#071830] dark:text-[#F4E7D3] break-words`}
    >
      {segments.map((seg, idx) => {
        if (seg.kind === 'streaming_block') {
          return (
            <div
              key={`stream-genui-${idx}`}
              className="my-3 rounded-xl border border-[#B57E42]/35 bg-[#D2B07E]/45 dark:border-[#B57E42]/35 dark:bg-[#B57E42]/20 px-4 py-3 flex items-center gap-2.5 text-xs text-[#071830] dark:text-[#DFC399]"
            >
              <Sparkles className="w-4 h-4 animate-pulse shrink-0" />
              <span>{seg.label}</span>
            </div>
          );
        }

        if (seg.kind === 'genui') {
          return <GenUiRenderer key={`genui-${idx}`} block={seg.block} isDark={isDark} />;
        }

        return (
          <div key={`md-${idx}`} className="rp-markdown-body">
            <ReactMarkdown
              remarkPlugins={[remarkGfm, remarkMath]}
              rehypePlugins={[rehypeKatex]}
              components={{
                h1: ({ children }) => (
                  <h1 className="text-[1.45em] font-bold tracking-tight mt-6 mb-3 text-[#071830] dark:text-[#E9D4B5]">
                    {children}
                  </h1>
                ),
                h2: ({ children }) => (
                  <h2 className="text-[1.22em] font-semibold tracking-tight mt-6 mb-2.5 text-[#071830] dark:text-[#E9D4B5]">
                    {children}
                  </h2>
                ),
                h3: ({ children }) => (
                  <h3 className="text-[1.06em] font-semibold mt-5 mb-2 text-[#071830] dark:text-[#E9D4B5]">
                    {children}
                  </h3>
                ),
                p: ({ children }) => <p className="my-3 leading-[1.74]">{children}</p>,
                ul: ({ children }) => <ul className="my-3 pl-5 list-disc space-y-1.5">{children}</ul>,
                ol: ({ children }) => <ol className="my-3 pl-5 list-decimal space-y-1.5">{children}</ol>,
                li: ({ children }) => <li className="leading-[1.68]">{children}</li>,
                blockquote: ({ children }) => (
                  <blockquote className="my-4 pl-4 border-l-3 border-[#071830]/70 dark:border-[#B57E42]/70 text-[#273B56] dark:text-[#E9D4B5] italic">
                    {children}
                  </blockquote>
                ),
                hr: () => <hr className="my-5 border-[#B57E42]/65 dark:border-[#B57E42]/40" />,
                table: ({ children }) => (
                  <div className="my-4 overflow-x-auto rounded-xl border border-[#B57E42]/65 dark:border-[#B57E42]/40">
                    <table className="w-full text-sm text-left border-collapse">{children}</table>
                  </div>
                ),
                thead: ({ children }) => (
                  <thead className="bg-[#F4E7D3] dark:bg-[#071830] text-[#071830] dark:text-[#E9D4B5]">
                    {children}
                  </thead>
                ),
                th: ({ children }) => (
                  <th className="px-3.5 py-2.5 text-xs font-semibold border-b border-[#B57E42]/65 dark:border-[#B57E42]/40">
                    {children}
                  </th>
                ),
                td: ({ children }) => (
                  <td className="px-3.5 py-2.5 border-b border-[#B57E42]/45/70 dark:border-[#1B3252] align-top">
                    {children}
                  </td>
                ),
                a: ({ href, children }) => {
                  if (!isSafeHttpUrl(href)) {
                    return <span className="underline decoration-dotted">{children}</span>;
                  }
                  return (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-[#071830] dark:text-[#DFC399] underline decoration-[#B57E42]/45 dark:decoration-[#DFC399]/50 underline-offset-2 hover:text-[#071830] dark:hover:text-[#E9D4B5]"
                    >
                      {children}
                      <ExternalLink className="w-3 h-3 inline shrink-0 opacity-75" />
                    </a>
                  );
                },
                code: ({ className, children, ...rest }) => {
                  const match = /language-([\w-]+)/.exec(className || '');
                  const rawCode = String(children ?? '').replace(/\n$/, '');
                  const isBlock = Boolean(match) || rawCode.includes('\n');

                  if (!isBlock) {
                    return (
                      <code
                        className="px-1.5 py-0.5 rounded-md text-[0.875em] font-mono bg-[#D2B07E]/75 dark:bg-[#1B3252] text-[#071830] dark:text-[#DFC399]"
                        {...rest}
                      >
                        {children}
                      </code>
                    );
                  }

                  const lang = (match?.[1] || '').toLowerCase();
                  if (lang === 'mermaid') {
                    return <MermaidDiagram code={rawCode} isDark={isDark} isStreaming={isStreaming} />;
                  }

                  return <CodeBlockWithCopy language={lang || 'text'} code={rawCode} isDark={isDark} />;
                },
              }}
            >
              {seg.content}
            </ReactMarkdown>
          </div>
        );
      })}

      {/* Render deterministic tool-attached Zod GenUI blocks (calculators, charts, notices, file previews) */}
      {extraBlocks.length > 0 && (
        <div className="mt-3 space-y-3">
          {extraBlocks.map((blk, i) => (
            <GenUiRenderer key={`attached-${blk.type}-${i}`} block={blk} isDark={isDark} />
          ))}
        </div>
      )}
    </div>
  );
};
