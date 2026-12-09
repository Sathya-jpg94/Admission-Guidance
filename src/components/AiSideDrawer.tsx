import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  ExternalLink,
  Flag,
  Globe,
  Maximize2,
  MessageSquare,
  Send,
  Square,
  ThumbsUp,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { apiFetch, streamChatMessage } from '../services/api';
import {
  formatVerificationLabel,
  isSafeHttpUrl,
  type AgentEventItem,
  type ChatMessage,
  type GenUiBlock,
  type PilotFeedbackRating,
  type RetrievedCitation,
  type WidgetCollegeCard,
} from '../types/portal';
import { GenerativeCollegeCards } from './ChatCollegeWidgets';
import { RichResponseRenderer } from './RichResponseRenderer';

export function AiSideDrawer() {
  const {
    aiDrawerOpen,
    aiDrawerPrompt,
    closeAiDrawer,
    clearAiDrawerPrompt,
    language,
    academicYear,
    responseLength,
    studentContext,
    theme,
  } = usePortal();
  const isDark = theme === 'dark';

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [activeAgent, setActiveAgent] = useState('');
  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streaming]);

  async function sendDrawerPrompt(raw: string) {
    const clean = raw.trim();
    if (!clean || streaming) return;

    setErrorMsg('');
    setInput('');
    setStreaming(true);
    setActiveAgent('Routing query...');

    const userMsg: ChatMessage = { role: 'user', content: clean };
    const placeholder: ChatMessage = {
      role: 'assistant',
      content: '',
      citations: [],
      agentEvents: [],
      widgetColleges: [],
      genUiBlocks: [],
    };
    setMessages((prev) => [...prev, userMsg, placeholder]);

    const controller = new AbortController();
    abortRef.current = controller;

    const events: AgentEventItem[] = [];
    const citations: RetrievedCitation[] = [];

    try {
      await streamChatMessage(
        {
          message: clean,
          conversation_id: conversationId ?? undefined,
          language,
          response_length: responseLength,
          academic_year: academicYear,
          enable_web_search: enableWebSearch,
          student_context: {
            stream: studentContext.stream,
            exam_code: studentContext.examCode,
            rank: studentContext.rank,
            category: studentContext.category,
            location: studentContext.district,
            annual_budget: studentContext.maxBudget,
          },
        },
        {
          onMeta: (m) => setConversationId(m.conversation_id),
          onIntent: (d) => {
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') copy[copy.length - 1] = { ...last, intent: d.intent };
              return copy;
            });
          },
          onAgentStarted: (ev) => setActiveAgent(`${ev.agent}...`),
          onAgentCompleted: (ev) => {
            events.push(ev);
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') copy[copy.length - 1] = { ...last, agentEvents: [...events] };
              return copy;
            });
          },
          onCitation: (cit) => {
            citations.push(cit as RetrievedCitation);
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') copy[copy.length - 1] = { ...last, citations: [...citations] };
              return copy;
            });
          },
          onChunk: ({ text }) => {
            setActiveAgent('');
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') copy[copy.length - 1] = { ...last, content: last.content + text };
              return copy;
            });
          },
          onDone: (doneData) => {
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = {
                  ...last,
                  id: Number(doneData.message_id || 0) || undefined,
                  content:
                    typeof doneData.content === 'string' && doneData.content.trim().length > 0
                      ? doneData.content
                      : last.content,
                  intent: String(doneData.intent || last.intent || ''),
                  genUiBlocks: (doneData.genui_blocks as GenUiBlock[]) || [],
                  citations: (doneData.citations as RetrievedCitation[]) || citations,
                  agentEvents: (doneData.agent_events as AgentEventItem[]) || events,
                  widgetColleges: (doneData.widget_colleges as WidgetCollegeCard[]) || [],
                  latencyMs: Number(doneData.latency_ms || 0) || undefined,
                  followUpSuggestions: (doneData.follow_up_suggestions as string[]) || [],
                  modelUsed: String(doneData.model_used || ''),
                };
              }
              return copy;
            });
          },
          onError: (msg) => {
            setStreaming(false);
            setActiveAgent('');
            setErrorMsg(msg);
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = { ...last, incomplete: true, incompleteReason: msg };
              }
              return copy;
            });
          },
        },
        controller.signal
      );
    } catch (err) {
      setStreaming(false);
      setActiveAgent('');
      if ((err as Error).name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : 'Unable to reach AI Co-Pilot.';
        setErrorMsg(msg);
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last?.role === 'assistant') {
            copy[copy.length - 1] = { ...last, incomplete: true, incompleteReason: msg };
          }
          return copy;
        });
      }
    } finally {
      setStreaming(false);
      setActiveAgent('');
      abortRef.current = null;
    }
  }

  useEffect(() => {
    if (aiDrawerOpen && aiDrawerPrompt) {
      const promptToRun = aiDrawerPrompt;
      clearAiDrawerPrompt();
      void sendDrawerPrompt(promptToRun);
    }
  }, [aiDrawerOpen, aiDrawerPrompt]);

  async function recordTelemetry(msgIdx: number, msg: ChatMessage, rating: PilotFeedbackRating) {
    setMessages((prev) => prev.map((m, i) => (i === msgIdx ? { ...m, feedbackGiven: rating } : m)));
    const prevUser = messages.slice(0, msgIdx).reverse().find((m) => m.role === 'user');
    try {
      await apiFetch('/feedback', {
        method: 'POST',
        body: JSON.stringify({
          message_id: msg.id,
          rating,
          surface: 'ai_side_drawer',
          query_text: prevUser?.content || '',
          chunk_ids: (msg.citations || []).map((c) => c.chunkId).filter((id) => id > 0),
          latency_ms: msg.latencyMs || 0,
        }),
      });
    } catch {
      // ignore telemetry error
    }
  }

  if (!aiDrawerOpen) return null;

  return (
    <aside
      aria-label="Docked AI Co-Pilot Drawer"
      className="flex h-full w-full sm:w-[440px] lg:w-[460px] shrink-0 flex-col border-l border-[#B57E42]/65 bg-[#DFC399] shadow-xl dark:border-[#B57E42]/40 dark:bg-[#101F30] z-30 fixed inset-y-0 right-0 xl:static"
    >
      {/* Drawer Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#B57E42]/65 rp-holo-chrome px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="h-4 w-4 shrink-0 text-[#071830] dark:text-[#DFC399]" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#071830] dark:text-white truncate">ResearchPilot Co-Pilot</h2>
            <p className="text-[11px] text-[#273B56] dark:text-[#E9D4B5]/75 truncate">
              Universal AI · {studentContext.examCode.replace(/_/g, ' ')} · Rank {studentContext.rank?.toLocaleString('en-IN') || 'Any'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setEnableWebSearch((w) => !w)}
            title="Toggle live web search"
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
              enableWebSearch
                ? 'border-[#B57E42] bg-[#D2B07E]/70 text-[#8C5C27] dark:border-[#B57E42]/45 dark:bg-[#B57E42]/30 dark:text-[#DFC399]'
                : 'border-[#B57E42]/65 text-[#273B56] dark:border-[#B57E42]/40 dark:text-[#E9D4B5]/75'
            }`}
          >
            <Globe className="h-3 w-3" />
            {enableWebSearch ? 'Web On' : 'Web Off'}
          </button>
          <Link
            to="/assistant"
            onClick={closeAiDrawer}
            title="Open full-screen AI Assistant"
            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1B3252]"
          >
            <Maximize2 className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={closeAiDrawer}
            aria-label="Close AI Co-Pilot drawer"
            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1B3252]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {messages.length === 0 ? (
          <div className="space-y-3 py-4 text-xs">
            <p className="font-semibold text-slate-900 dark:text-white">
              Ask any question without leaving this page
            </p>
            <p className="text-slate-600 dark:text-[#F4E7D3] leading-relaxed">
              Ask about code, math, data analysis, study plans, OR click <strong>Guide</strong> on any college row to inspect fees, cutoffs, and portal steps using your live profile.
            </p>
            <div className="space-y-2 pt-1">
              {[
                `Best ${studentContext.stream} colleges for rank ${studentContext.rank || 15000} (${studentContext.category}) with fees & portals`,
                'Solve x^2 - 7x + 12 = 0 step by step',
                'Compare Python vs JavaScript vs TypeScript for backend APIs',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendDrawerPrompt(q)}
                  className="w-full rounded-xl border border-[#B57E42]/65 bg-[#F4E7D3] p-2.5 text-left text-xs text-slate-700 hover:border-[#071830]/60 hover:bg-white dark:border-[#B57E42]/40 dark:bg-[#101F30]/85 dark:text-[#F4E7D3]"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div key={idx}>
              {msg.role === 'user' ? (
                <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-sm bg-[#071830] dark:bg-[#B57E42] px-3.5 py-2.5 text-xs text-white">
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {idx === messages.length - 1 && streaming && !msg.content && !msg.incomplete && (
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#E9D4B5]/75">
                      <span className="h-2 w-2 rounded-full bg-[#B57E42] animate-ping" />
                      <span>{activeAgent || 'Generating response...'}</span>
                    </div>
                  )}

                  {msg.incomplete && !msg.content && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                      {msg.incompleteReason || 'Request could not be completed.'}
                    </div>
                  )}

                  {msg.content && (
                    <RichResponseRenderer
                      content={msg.content}
                      attachedBlocks={msg.genUiBlocks}
                      isDark={isDark}
                      isStreaming={idx === messages.length - 1 && streaming}
                      compact
                    />
                  )}

                  <GenerativeCollegeCards colleges={msg.widgetColleges} compact />

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2 border-t border-[#B57E42]/65 dark:border-[#B57E42]/40 pt-2 text-[11px]">
                      <div className="flex items-center justify-between text-slate-500 dark:text-[#E9D4B5]/75">
                        <span className="font-semibold">Sources ({msg.citations.length})</span>
                        <Link to="/knowledge" onClick={closeAiDrawer} className="text-[#071830] dark:text-[#DFC399] hover:underline">
                          Knowledge Index →
                        </Link>
                      </div>
                      <ul className="mt-1 space-y-1 text-slate-600 dark:text-[#F4E7D3]">
                        {msg.citations.slice(0, 3).map((cit, cIdx) => (
                          <li key={`${cit.chunkId}-${cIdx}`} className="flex flex-wrap items-center gap-x-1.5">
                            <span className="font-medium text-slate-900 dark:text-white">{cit.title}</span>
                            <span>· {formatVerificationLabel(cit.verificationStatus)}</span>
                            {isSafeHttpUrl(cit.officialUrl) && (
                              <a
                                href={cit.officialUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-[#071830] dark:text-[#DFC399] hover:underline"
                              >
                                Open <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {msg.content && !(idx === messages.length - 1 && streaming) && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-[#E9D4B5]/75">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(msg.content);
                          setCopiedIdx(idx);
                          setTimeout(() => setCopiedIdx(null), 1500);
                        }}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-100 dark:hover:bg-[#1B3252]"
                      >
                        {copiedIdx === idx ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                        {copiedIdx === idx ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => recordTelemetry(idx, msg, 'helpful')}
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${
                          msg.feedbackGiven === 'helpful'
                            ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'border-[#B57E42]/65 dark:border-[#B57E42]/40 hover:bg-slate-100 dark:hover:bg-[#1B3252]'
                        }`}
                      >
                        <ThumbsUp className="h-3 w-3" /> Helpful
                      </button>
                      {msg.intent === 'college_admissions' && (
                        <button
                          type="button"
                          onClick={() => recordTelemetry(idx, msg, 'outdated_cutoff')}
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${
                            msg.feedbackGiven === 'outdated_cutoff'
                              ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                              : 'border-[#B57E42]/65 dark:border-[#B57E42]/40 hover:bg-slate-100 dark:hover:bg-[#1B3252]'
                          }`}
                        >
                          <Flag className="h-3 w-3" /> Outdated
                        </button>
                      )}
                      {msg.latencyMs ? (
                        <span className="ml-auto font-mono text-[10px] opacity-75">
                          {(msg.latencyMs / 1000).toFixed(1)}s
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}

        {errorMsg && (
          <div className="rounded-xl border border-red-500/35 bg-red-50 dark:bg-red-950/35 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Drawer Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendDrawerPrompt(input);
        }}
        className="flex shrink-0 items-center gap-2 border-t border-[#B57E42]/65 dark:border-[#B57E42]/40 p-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask anything — code, math, or college details..."
          className="flex-1 rounded-xl border border-slate-200 bg-[#DFC399] px-3 py-2 text-xs text-slate-900 focus:border-[#071830] focus:outline-none dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-slate-100"
        />
        {streaming ? (
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              setStreaming(false);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-red-600 px-3 text-xs font-medium text-white"
          >
            <Square className="h-3 w-3" /> Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#071830] px-3 text-xs font-medium text-white hover:bg-[#101F30] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        )}
      </form>
    </aside>
  );
}
