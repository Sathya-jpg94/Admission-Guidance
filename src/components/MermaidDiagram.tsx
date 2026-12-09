import React, { useEffect, useId, useState } from 'react';
import { Check, Code2, Copy, Maximize2, Minimize2, Network } from 'lucide-react';

interface MermaidDiagramProps {
  code: string;
  title?: string;
  subtitle?: string;
  caption?: string;
  isDark?: boolean;
  isStreaming?: boolean;
}

let mermaidModulePromise: Promise<typeof import('mermaid')> | null = null;
function loadMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import('mermaid');
  }
  return mermaidModulePromise;
}

export const MermaidDiagram: React.FC<MermaidDiagramProps> = ({
  code,
  title,
  subtitle,
  caption,
  isDark = false,
  isStreaming = false,
}) => {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const trimmed = code.trim();
    if (!trimmed || isStreaming) {
      return;
    }

    async function renderDiagram() {
      try {
        const mod = await loadMermaid();
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: isDark ? 'dark' : 'default',
          fontFamily: 'Inter, system-ui, sans-serif',
          flowchart: { useMaxWidth: true, htmlLabels: false, curve: 'basis' },
          sequence: { useMaxWidth: true },
        });
        const uniqueId = `rp_mermaid_${reactId}_${Date.now()}`;
        const { svg } = await mermaid.render(uniqueId, trimmed);
        if (!cancelled) {
          setSvgMarkup(svg);
          setRenderError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setSvgMarkup('');
          setRenderError(err instanceof Error ? err.message : 'Unable to parse diagram syntax.');
        }
      }
    }

    void renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [code, isDark, isStreaming, reactId]);

  const copySource = async () => {
    try {
      await navigator.clipboard.writeText(code.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div
      className={`my-4 rounded-2xl border overflow-hidden transition-colors ${
        isDark
          ? 'border-[#B57E42]/40 bg-[#101F30] text-[#F4E7D3]'
          : 'border-[#B57E42]/65 bg-[#DFC399] text-[#071830]'
      }`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b ${
          isDark ? 'border-[#B57E42]/40 bg-[#071830]' : 'border-[#B57E42]/65 bg-[#F4E7D3]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Network className="w-4 h-4 text-[#071830] dark:text-[#DFC399] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">{title || 'Architecture & Flow Diagram'}</div>
            {subtitle && (
              <div className="text-[11px] text-[#273B56] dark:text-[#E9D4B5] truncate">{subtitle}</div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border border-[#B57E42]/65 dark:border-[#B57E42]/40 hover:bg-[#CCA36B]/60 dark:hover:bg-[#1B3252] transition-colors"
          >
            <Code2 className="w-3.5 h-3.5" />
            {showSource ? 'View Diagram' : 'Source'}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border border-[#B57E42]/65 dark:border-[#B57E42]/40 hover:bg-[#CCA36B]/60 dark:hover:bg-[#1B3252] transition-colors"
            title={expanded ? 'Collapse diagram' : 'Expand diagram'}
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={copySource}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border border-[#B57E42]/65 dark:border-[#B57E42]/40 hover:bg-[#CCA36B]/60 dark:hover:bg-[#1B3252] transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      <div className={`p-4 overflow-x-auto ${expanded ? 'max-h-[75vh]' : 'max-h-[440px]'}`}>
        {isStreaming ? (
          <div className="py-6 text-center text-xs text-[#273B56] dark:text-[#E9D4B5] animate-pulse">
            Rendering diagram once stream completes…
          </div>
        ) : showSource || renderError ? (
          <div>
            {renderError && (
              <p className="text-[11px] text-[#8C5C27] dark:text-[#DFC399] mb-2">
                Diagram source shown cleanly (Mermaid layout notice: {renderError.slice(0, 120)})
              </p>
            )}
            <pre className="text-xs font-mono leading-relaxed p-3 rounded-xl bg-[#071830] text-[#F4E7D3] overflow-x-auto">
              <code>{code.trim()}</code>
            </pre>
          </div>
        ) : svgMarkup ? (
          <div
            className="flex justify-center [&_svg]:max-w-full [&_svg]:h-auto"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        ) : (
          <div className="py-6 text-center text-xs text-[#273B56] dark:text-[#E9D4B5]">
            Preparing diagram…
          </div>
        )}
      </div>

      {caption && (
        <div className="px-4 py-2 border-t border-[#B57E42]/65 dark:border-[#B57E42]/40 text-[11px] text-[#273B56] dark:text-[#E9D4B5]">
          {caption}
        </div>
      )}
    </div>
  );
};
