import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Flag,
  Globe,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Paperclip,
  Play,
  Plus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GenerativeCollegeCards } from '../components/ChatCollegeWidgets';
import { RichResponseRenderer } from '../components/RichResponseRenderer';
import { usePortal } from '../context/PortalContext';
import { apiFetch, streamChatMessage } from '../services/api';
import {
  formatVerificationLabel,
  isSafeHttpUrl,
  type AgentEventItem,
  type ChatMessage,
  type ConversationItem,
  type GenUiBlock,
  type PilotFeedbackRating,
  type RetrievedCitation,
  type WidgetCollegeCard,
} from '../types/portal';

const STARTER_PROMPTS = [
  {
    tag: 'Programming',
    text: 'Implement binary search in Java with iterative & recursive versions, complexity analysis, and edge cases.',
  },
  {
    tag: 'Mathematics',
    text: 'Solve 2x^2 - 5x + 3 = 0 step by step and explain the discriminant and roots.',
  },
  {
    tag: 'Data & Chart',
    text: 'Analyze this quarterly SaaS revenue dataset and visualize the trend:\nQuarter,Revenue,Profit\nQ1,120,32\nQ2,148,45\nQ3,176,58\nQ4,218,76',
  },
  {
    tag: 'System Design',
    text: 'Design a scalable modern web application architecture with a clear Mermaid architecture diagram.',
  },
  {
    tag: 'Study Roadmap',
    text: 'Build a structured 30-day DSA interview preparation roadmap with interactive milestones.',
  },
  {
    tag: 'Admissions',
    text: 'Recommend AP EAPCET CSE colleges for rank 15000 (OC) under ₹1.5 lakh budget with official portals and cutoffs.',
  },
];

function formatIntentBadge(intent?: string): string {
  if (!intent) return '';
  return intent
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function AssistantPage() {
  const { language, setLanguage, academicYear, responseLength, studentContext, theme } = usePortal();
  const isDark = theme === 'dark';
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [retainedContext, setRetainedContext] = useState<Record<string, unknown>>({});

  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [activeAgentNotice, setActiveAgentNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [showHistory, setShowHistory] = useState(true);
  const [showContextPanel, setShowContextPanel] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [expandedDetails, setExpandedDetails] = useState<Record<number, boolean>>({});
  const [drawerCitations, setDrawerCitations] = useState<RetrievedCitation[] | null>(null);

  const [attachment, setAttachment] = useState<{ name: string; summary: string } | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [listening, setListening] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const userScrolledUpRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoQueryFiredRef = useRef<string | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiFetch<{ conversations: ConversationItem[] }>('/conversations');
      setConversations(data.conversations || []);
    } catch {
      setConversations([]);
    }
  }, []);

  const loadConversationDetail = useCallback(async (id: number) => {
    try {
      const data = await apiFetch<{
        conversation: ConversationItem & { context: Record<string, unknown> };
        messages: ChatMessage[];
      }>(`/conversations/${id}`);
      const hydrated = (data.messages || []).map((m) => {
        const sd = (m.structuredData || {}) as {
          intent?: string;
          genUiBlocks?: GenUiBlock[];
        };
        return {
          ...m,
          intent: m.intent || sd.intent,
          genUiBlocks: m.genUiBlocks || (Array.isArray(sd.genUiBlocks) ? sd.genUiBlocks : undefined),
        };
      });
      setActiveConvId(id);
      setMessages(hydrated);
      setRetainedContext(data.conversation?.context || {});
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load conversation.');
    }
  }, []);

  useEffect(() => {
    loadConversations();
    const convParam = searchParams.get('conv');
    if (convParam && /^\d+$/.test(convParam)) {
      loadConversationDetail(Number(convParam));
    }
  }, [loadConversations, loadConversationDetail, searchParams]);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const away = distanceFromBottom > 120;
    userScrolledUpRef.current = away;
    setShowJumpToBottom(away);
  }, []);

  const scrollToLatest = useCallback((force = false) => {
    if (!force && userScrolledUpRef.current) return;
    bottomRef.current?.scrollIntoView({ behavior: force ? 'smooth' : 'auto' });
  }, []);

  useEffect(() => {
    scrollToLatest(false);
  }, [messages, scrollToLatest]);

  useEffect(() => {
    return () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  function startNewChat() {
    abortRef.current?.abort();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeakingIdx(null);
    setStreaming(false);
    setActiveConvId(null);
    setMessages([]);
    setRetainedContext({});
    setErrorMsg('');
    setAttachment(null);
    setSearchParams({});
  }

  async function deleteConversation(id: number, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await apiFetch(`/conversations/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) startNewChat();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete conversation.');
    }
  }

  async function sendPrompt(textToSend: string) {
    const clean = textToSend.trim();
    if (!clean || streaming) return;

    setErrorMsg('');
    setInput('');
    setStreaming(true);
    setActiveAgentNotice('Analyzing request...');
    userScrolledUpRef.current = false;
    setShowJumpToBottom(false);

    const userMsg: ChatMessage = { role: 'user', content: clean };
    const assistantPlaceholder: ChatMessage = {
      role: 'assistant',
      content: '',
      citations: [],
      agentEvents: [],
      genUiBlocks: [],
    };

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);

    const controller = new AbortController();
    abortRef.current = controller;

    let convId = activeConvId;
    const streamedCitations: RetrievedCitation[] = [];
    const streamedEvents: AgentEventItem[] = [];
    let detectedIntent = '';

    try {
      await streamChatMessage(
        {
          message: clean,
          conversation_id: convId ?? undefined,
          language,
          response_length: responseLength,
          academic_year: academicYear,
          attachment_summary: attachment?.summary,
          attachment_name: attachment?.name,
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
          onMeta: (meta) => {
            convId = meta.conversation_id;
            setActiveConvId(meta.conversation_id);
          },
          onIntent: (intentData) => {
            detectedIntent = intentData.intent;
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = { ...last, intent: intentData.intent };
              }
              return copy;
            });
          },
          onAgentStarted: (ev) => {
            setActiveAgentNotice(`${ev.agent}...`);
          },
          onAgentCompleted: (ev) => {
            streamedEvents.push(ev);
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last && last.role === 'assistant') {
                copy[copy.length - 1] = { ...last, agentEvents: [...streamedEvents] };
              }
              return copy;
            });
          },
          onCitation: (cit) => {
            streamedCitations.push(cit as RetrievedCitation);
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last && last.role === 'assistant') {
                copy[copy.length - 1] = { ...last, citations: [...streamedCitations] };
              }
              return copy;
            });
          },
          onChunk: ({ text }) => {
            setActiveAgentNotice('');
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last && last.role === 'assistant') {
                copy[copy.length - 1] = { ...last, content: last.content + text };
              }
              return copy;
            });
          },
          onDone: (doneData) => {
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last && last.role === 'assistant') {
                const validatedContent =
                  typeof doneData.content === 'string' && doneData.content.trim().length > 0
                    ? doneData.content
                    : last.content;
                copy[copy.length - 1] = {
                  ...last,
                  id: Number(doneData.message_id || 0) || undefined,
                  content: validatedContent,
                  intent: String(doneData.intent || detectedIntent || ''),
                  genUiBlocks: (doneData.genui_blocks as GenUiBlock[]) || [],
                  citations: (doneData.citations as RetrievedCitation[]) || streamedCitations,
                  agentEvents: (doneData.agent_events as AgentEventItem[]) || streamedEvents,
                  widgetColleges: (doneData.widget_colleges as WidgetCollegeCard[]) || [],
                  latencyMs: Number(doneData.latency_ms || 0) || undefined,
                  followUpSuggestions: (doneData.follow_up_suggestions as string[]) || [],
                  modelUsed: String(doneData.model_used || ''),
                  incomplete: false,
                  incompleteReason: undefined,
                };
              }
              return copy;
            });
            if (doneData.context) {
              setRetainedContext(doneData.context as Record<string, unknown>);
            }
            setAttachment(null);
            loadConversations();
          },
          onError: (msg) => {
            setStreaming(false);
            setActiveAgentNotice('');
            setErrorMsg(msg);
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = {
                  ...last,
                  incomplete: true,
                  incompleteReason: msg,
                };
              }
              return copy;
            });
          },
        },
        controller.signal
      );
    } catch (err) {
      setStreaming(false);
      setActiveAgentNotice('');
      if ((err as Error).name === 'AbortError') {
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last?.role === 'assistant') {
            copy[copy.length - 1] = {
              ...last,
              incomplete: true,
              incompleteReason: last.content
                ? 'Generation stopped by user — partial response preserved.'
                : 'Generation stopped before any tokens arrived.',
            };
          }
          return copy;
        });
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to stream response.';
        setErrorMsg(msg);
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last?.role === 'assistant') {
            copy[copy.length - 1] = {
              ...last,
              incomplete: true,
              incompleteReason: msg,
            };
          }
          return copy;
        });
      }
    } finally {
      setStreaming(false);
      setActiveAgentNotice('');
      abortRef.current = null;
    }
  }

  useEffect(() => {
    const qParam = searchParams.get('q');
    if (qParam && qParam.trim() && autoQueryFiredRef.current !== qParam) {
      autoQueryFiredRef.current = qParam;
      setSearchParams({}, { replace: true });
      void sendPrompt(qParam);
    }
  }, [searchParams]);

  function handleStop() {
    abortRef.current?.abort();
    setStreaming(false);
    setActiveAgentNotice('');
  }

  function handleRegenerate(msgIdx?: number) {
    if (streaming) return;
    const slice = typeof msgIdx === 'number' ? messages.slice(0, msgIdx) : messages;
    const prevUser = [...slice].reverse().find((m) => m.role === 'user');
    if (prevUser) {
      void sendPrompt(prevUser.content);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setErrorMsg('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const data = await apiFetch<{ original_name: string; extracted_summary: string }>('/documents/upload', {
        method: 'POST',
        body: fd,
      });
      setAttachment({ name: data.original_name, summary: data.extracted_summary });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process attachment.');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleVoiceInput() {
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg('Voice input is not supported in this browser.');
      return;
    }
    const recognition = new (SpeechRec as new () => {
      lang: string;
      interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onend: () => void;
      onerror: () => void;
      start: () => void;
    })();
    recognition.lang = language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognition.start();
  }

  function handleSpeakToggle(idx: number, text: string) {
    if (!('speechSynthesis' in window)) return;
    if (speakingIdx === idx) {
      window.speechSynthesis.cancel();
      setSpeakingIdx(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleaned = text
      .replace(/```[\s\S]*?```/g, ' code block omitted ')
      .replace(/[#*`|>_$]/g, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, 1800);
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
    utterance.onend = () => setSpeakingIdx(null);
    utterance.onerror = () => setSpeakingIdx(null);
    setSpeakingIdx(idx);
    window.speechSynthesis.speak(utterance);
  }

  function downloadSingleResponse(msg: ChatMessage, idx: number) {
    const blob = new Blob([msg.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `researchpilot-answer-${idx + 1}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleFeedback(msgIdx: number, messageId: number | undefined, rating: PilotFeedbackRating) {
    const targetMsg = messages[msgIdx];
    const prevUser = messages.slice(0, msgIdx).reverse().find((m) => m.role === 'user');
    setMessages((prev) =>
      prev.map((m, i) => (i === msgIdx ? { ...m, feedbackGiven: rating } : m))
    );
    try {
      await apiFetch('/feedback', {
        method: 'POST',
        body: JSON.stringify({
          message_id: messageId,
          rating,
          surface: 'assistant_page',
          query_text: prevUser?.content || '',
          chunk_ids: (targetMsg?.citations || []).map((c) => c.chunkId).filter((id) => id > 0),
          latency_ms: targetMsg?.latencyMs || 0,
        }),
      });
    } catch {
      // ignore network error
    }
  }

  function exportConversation() {
    if (messages.length === 0) return;
    const md = messages
      .map((m) => `## ${m.role === 'user' ? 'User' : 'ResearchPilot AI'}\n\n${m.content}\n`)
      .join('\n---\n\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `researchpilot-conversation-${activeConvId || 'session'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className={`flex flex-col rounded-2xl border border-[#B57E42]/65 bg-[#DFC399] dark:border-[#B57E42]/40 dark:bg-[#101F30] overflow-hidden shadow-sm ${
        fullscreen ? 'fixed inset-2 z-50 shadow-2xl' : 'h-[calc(100vh-148px)] min-h-[600px]'
      }`}
    >
      {/* Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B57E42]/65 bg-[#DFC399] rp-holo-chrome px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((h) => !h)}
            className="rounded-lg border border-[#B57E42]/65 px-2.5 py-1.5 text-xs font-medium text-[#071830] hover:bg-[#E9D4B5] dark:border-[#B57E42]/40 dark:text-[#F4E7D3] dark:hover:bg-[#1B3252] whitespace-nowrap"
          >
            {showHistory ? 'Hide History' : 'History'}
          </button>
          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1 rounded-lg bg-[#071830] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#101F30] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" /> New Chat
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEnableWebSearch((w) => !w)}
            title="Toggle real-time Google Search grounding for live updates"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              enableWebSearch
                ? 'border-[#B57E42] bg-[#D2B07E]/70 text-[#8C5C27] dark:border-[#B57E42]/45 dark:bg-[#B57E42]/30 dark:text-[#DFC399]'
                : 'border-[#B57E42]/65 text-[#273B56] hover:bg-[#E9D4B5] dark:border-[#B57E42]/40 dark:text-[#E9D4B5]/75 dark:hover:bg-[#1B3252]'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Live Web: {enableWebSearch ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => setShowContextPanel((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              showContextPanel
                ? 'border-[#071830] bg-[#D2B07E]/80 text-[#071830] dark:border-[#B57E42]/45 dark:bg-[#B57E42]/30 dark:text-[#DFC399]'
                : 'border-[#B57E42]/65 text-[#273B56] hover:bg-[#E9D4B5] dark:border-[#B57E42]/40 dark:text-[#F4E7D3] dark:hover:bg-[#1B3252]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Profile Context
          </button>
          <button
            type="button"
            onClick={exportConversation}
            disabled={messages.length === 0}
            title="Export full conversation as Markdown"
            className="rounded-lg border border-[#B57E42]/65 p-1.5 text-[#273B56] hover:bg-[#E9D4B5] disabled:opacity-40 dark:border-[#B57E42]/40 dark:text-[#F4E7D3] dark:hover:bg-[#1B3252]"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            title={fullscreen ? 'Exit fullscreen' : 'Fullscreen reading mode'}
            className="rounded-lg border border-[#B57E42]/65 p-1.5 text-[#273B56] hover:bg-[#E9D4B5] dark:border-[#B57E42]/40 dark:text-[#F4E7D3] dark:hover:bg-[#1B3252]"
          >
            {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Main Split Body */}
      <div className="flex flex-1 min-h-0">
        {/* Conversation History Sidebar */}
        {showHistory && (
          <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-[#B57E42]/65 bg-[#F4E7D3] dark:border-[#B57E42]/35 dark:bg-[#071830]">
            <div className="px-3.5 py-2.5 text-xs font-semibold text-[#273B56] dark:text-[#E9D4B5]/75 border-b border-[#B57E42]/65 dark:border-[#B57E42]/35">
              Recent Threads ({conversations.length})
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {conversations.length === 0 ? (
                <p className="p-3 text-xs text-[#273B56] dark:text-[#E9D4B5]/75">
                  Your saved conversations will appear here.
                </p>
              ) : (
                conversations.map((conv) => (
                  <div
                    key={conv.id}
                    onClick={() => loadConversationDetail(conv.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && loadConversationDetail(conv.id)}
                    className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                      activeConvId === conv.id
                        ? 'bg-[#DFC399] font-semibold text-[#071830] border border-[#B57E42]/65 dark:bg-[#1B3252] dark:text-white dark:border-[#B57E42]/30'
                        : 'text-[#273B56] hover:bg-white/80 dark:text-[#F4E7D3] dark:hover:bg-[#1B3252]'
                    }`}
                  >
                    <span className="truncate">{conv.title}</span>
                    <button
                      type="button"
                      onClick={(e) => deleteConversation(conv.id, e)}
                      aria-label="Delete conversation"
                      className="opacity-0 group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}

        {/* Clean Wide Reading Workspace */}
        <div className="relative flex flex-1 flex-col min-w-0 bg-[#DFC399] dark:bg-[#101F30]">
          {showContextPanel && (
            <div className="border-b border-[#B57E42]/65 bg-[#F4E7D3] px-4 py-2 text-xs dark:border-[#B57E42]/40 dark:bg-[#101F30]/85">
              <div className="mx-auto max-w-[900px] flex flex-wrap items-center gap-x-3 gap-y-1 text-[#273B56] dark:text-[#F4E7D3]">
                <span className="font-semibold text-[#071830] dark:text-white">Admission Context:</span>
                <span>Stream: {String(retainedContext.stream || studentContext.stream)}</span>
                <span>·</span>
                <span>Exam: {String(retainedContext.exam_code || studentContext.examCode).replace(/_/g, ' ')}</span>
                <span>·</span>
                <span>Rank: {retainedContext.rank || studentContext.rank ? Number(retainedContext.rank || studentContext.rank).toLocaleString('en-IN') : 'Any'}</span>
                <span>·</span>
                <span>Category: {String(retainedContext.category || studentContext.category)}</span>
              </div>
            </div>
          )}

          {/* Message Stream */}
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto px-4 py-6 sm:px-8"
          >
            <div className="mx-auto max-w-[900px] space-y-8">
              {messages.length === 0 ? (
                <div className="py-6 sm:py-10">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-[#B57E42]/40 bg-[#D2B07E]/80 px-3 py-1 text-xs font-semibold text-[#071830] dark:border-[#B57E42]/40 dark:bg-[#B57E42]/30 dark:text-[#DFC399] mb-3">
                    <Sparkles className="h-3.5 w-3.5" />
                    Universal Adaptive Intelligence · Rich Generative UI
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                    Ask ResearchPilot AI anything
                  </h1>
                  <p className="mt-2.5 text-[15px] leading-relaxed text-slate-600 dark:text-[#F4E7D3] max-w-2xl">
                    Code, mathematics with LaTeX equations, interactive charts &amp; dataset analysis, Mermaid architecture diagrams, study roadmaps, document summaries, live web research, and verified college admission guidance — all in one clean workspace.
                  </p>

                  <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {STARTER_PROMPTS.map((item) => (
                      <button
                        key={item.tag}
                        type="button"
                        onClick={() => sendPrompt(item.text)}
                        className="group rounded-xl border border-[#B57E42]/65 bg-[#F4E7D3]/80 p-4 text-left hover:border-[#071830]/60 hover:bg-white transition-all dark:border-[#B57E42]/40 dark:bg-[#101F30]/85 dark:hover:border-[#B57E42]/60 dark:hover:bg-[#1B3252]"
                      >
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#071830] dark:text-[#DFC399] mb-1.5">
                          {item.tag}
                        </div>
                        <p className="text-xs sm:text-[13px] leading-relaxed text-slate-700 dark:text-[#F4E7D3] line-clamp-3">
                          {item.text.replace(/\n/g, ' ')}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg, idx) => {
                  const isLast = idx === messages.length - 1;
                  const isCurrentlyStreaming = isLast && streaming;

                  if (msg.role === 'user') {
                    return (
                      <div key={idx} className="flex justify-end">
                        <div className="max-w-2xl rounded-2xl rounded-tr-sm bg-[#071830] dark:bg-[#B57E42] px-4 py-3 text-[15px] leading-relaxed text-white shadow-xs">
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <article key={idx} className="space-y-3">
                      {/* Minimal Assistant Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="h-6 w-6 rounded-full bg-gradient-to-br from-[#071830] to-[#B57E42] flex items-center justify-center text-[#F4E7D3] text-[11px] font-bold shadow-xs">
                            RP
                          </div>
                          <span className="text-sm font-semibold text-slate-900 dark:text-white">
                            ResearchPilot AI
                          </span>
                          {msg.intent && (
                            <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-[#F4E7D3]">
                              {formatIntentBadge(msg.intent)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                          {msg.latencyMs ? <span>{(msg.latencyMs / 1000).toFixed(1)}s</span> : null}
                          {msg.modelUsed ? <span>{msg.modelUsed}</span> : null}
                        </div>
                      </div>

                      {/* Subtle live thinking indicator before first token arrives */}
                      {isCurrentlyStreaming && !msg.content && !msg.incomplete && (
                        <div className="flex items-center gap-2.5 py-2 text-sm text-slate-500 dark:text-[#E9D4B5]/75">
                          <span className="h-2 w-2 rounded-full bg-[#B57E42] animate-ping" />
                          <span>{activeAgentNotice || 'Generating response...'}</span>
                        </div>
                      )}

                      {/* Clean, glare-free Rich Response Renderer */}
                      {msg.content && (
                        <RichResponseRenderer
                          content={msg.content}
                          attachedBlocks={msg.genUiBlocks}
                          isDark={isDark}
                          isStreaming={isCurrentlyStreaming}
                        />
                      )}

                      {/* Partial / Stopped / Interrupted Stream Notice */}
                      {msg.incomplete && (
                        <div className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
                          <div className="flex items-center gap-2">
                            <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
                            <span>{msg.incompleteReason || 'Response ended early — partial answer preserved.'}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {msg.content && (
                              <button
                                type="button"
                                onClick={() => sendPrompt('Please continue from where you stopped.')}
                                disabled={streaming}
                                className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                              >
                                Continue
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRegenerate(idx)}
                              disabled={streaming}
                              className="rounded-md border border-amber-500/40 px-2.5 py-1 text-[11px] font-semibold hover:bg-amber-500/10"
                            >
                              Retry
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Admission-Specific College Cards (only rendered when intent is college_admissions) */}
                      {msg.widgetColleges && msg.widgetColleges.length > 0 && (
                        <GenerativeCollegeCards colleges={msg.widgetColleges} />
                      )}

                      {/* Compact Collapsible Research Activity & Sources (collapsed by default) */}
                      {!isCurrentlyStreaming &&
                        ((msg.citations && msg.citations.length > 0) ||
                          (msg.agentEvents && msg.agentEvents.length > 0)) && (
                          <div className="pt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-[#E9D4B5]/75">
                            {msg.citations && msg.citations.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setDrawerCitations(msg.citations || [])}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#B57E42]/65 dark:border-[#B57E42]/40 px-2.5 py-1 font-medium text-[#071830] dark:text-[#DFC399] hover:bg-slate-50 dark:hover:bg-[#1B3252] transition-colors"
                              >
                                <BookOpen className="h-3.5 w-3.5" />
                                Sources ({msg.citations.length})
                              </button>
                            )}
                            {msg.agentEvents && msg.agentEvents.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedDetails((prev) => ({ ...prev, [idx]: !prev[idx] }))
                                }
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium hover:bg-slate-100 dark:hover:bg-[#1B3252] transition-colors"
                              >
                                {expandedDetails[idx] ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                                Research activity ({msg.agentEvents.length} steps)
                              </button>
                            )}
                          </div>
                        )}

                      {expandedDetails[idx] && msg.agentEvents && msg.agentEvents.length > 0 && (
                        <ul className="rounded-xl border border-[#B57E42]/65 dark:border-[#B57E42]/40 bg-slate-50 dark:bg-[#101F30]/70 p-3 space-y-1.5 text-xs">
                          {msg.agentEvents.map((ev, eIdx) => (
                            <li key={eIdx} className="flex items-start justify-between gap-3">
                              <div>
                                <span className="font-semibold text-slate-800 dark:text-slate-100">{ev.agent}: </span>
                                <span className="text-slate-600 dark:text-[#F4E7D3]">{ev.summary}</span>
                              </div>
                              <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                                {ev.durationMs}ms
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {/* Complete Intelligent Response Action Bar */}
                      {msg.content && !isCurrentlyStreaming && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-[#E9D4B5]/75">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(msg.content);
                              setCopiedIdx(idx);
                              setTimeout(() => setCopiedIdx(null), 1600);
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#1B3252] transition-colors"
                          >
                            {copiedIdx === idx ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedIdx === idx ? 'Copied' : 'Copy'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRegenerate(idx)}
                            disabled={streaming}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#1B3252] disabled:opacity-40 transition-colors"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Regenerate
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSpeakToggle(idx, msg.content)}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#1B3252] transition-colors ${
                              speakingIdx === idx ? 'text-[#071830] dark:text-[#DFC399] font-medium' : ''
                            }`}
                          >
                            {speakingIdx === idx ? (
                              <VolumeX className="h-3.5 w-3.5" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5" />
                            )}
                            {speakingIdx === idx ? 'Stop' : 'Read Aloud'}
                          </button>

                          <button
                            type="button"
                            onClick={() => downloadSingleResponse(msg, idx)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#1B3252] transition-colors"
                            title="Download this response as Markdown"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                            Download
                          </button>

                          {isLast && (
                            <>
                              <button
                                type="button"
                                onClick={() => sendPrompt('Please continue from where you left off.')}
                                disabled={streaming}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#1B3252] transition-colors"
                              >
                                <Play className="h-3 w-3" />
                                Continue
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  sendPrompt('Explain the previous answer further with concrete examples and deeper detail.')
                                }
                                disabled={streaming}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-slate-100 dark:hover:bg-[#1B3252] transition-colors"
                              >
                                <Sparkles className="h-3 w-3" />
                                Explain Further
                              </button>
                            </>
                          )}

                          {/* Feedback Controls */}
                          <div className="ml-auto flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleFeedback(idx, msg.id, 'helpful')}
                              aria-label="Like response"
                              className={`rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-[#1B3252] ${
                                msg.feedbackGiven === 'helpful' ? 'text-emerald-600 dark:text-emerald-400' : ''
                              }`}
                            >
                              <ThumbsUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFeedback(idx, msg.id, 'unhelpful')}
                              aria-label="Dislike response"
                              className={`rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-[#1B3252] ${
                                msg.feedbackGiven === 'unhelpful' ? 'text-red-500' : ''
                              }`}
                            >
                              <ThumbsDown className="h-3.5 w-3.5" />
                            </button>
                            {msg.intent === 'college_admissions' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleFeedback(idx, msg.id, 'outdated_cutoff')}
                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${
                                    msg.feedbackGiven === 'outdated_cutoff'
                                      ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                                      : 'border-[#B57E42]/65 dark:border-[#B57E42]/40 hover:bg-slate-100 dark:hover:bg-[#1B3252]'
                                  }`}
                                >
                                  <Flag className="h-3 w-3" /> Outdated Cutoff
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleFeedback(idx, msg.id, 'wrong_fee')}
                                  className={`rounded border px-1.5 py-0.5 text-[11px] ${
                                    msg.feedbackGiven === 'wrong_fee'
                                      ? 'border-red-500 bg-red-500/10 text-red-600 dark:text-red-300'
                                      : 'border-[#B57E42]/65 dark:border-[#B57E42]/40 hover:bg-slate-100 dark:hover:bg-[#1B3252]'
                                  }`}
                                >
                                  Wrong Fee
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Follow-Up Suggestions */}
                      {isLast &&
                        msg.followUpSuggestions &&
                        msg.followUpSuggestions.length > 0 &&
                        !streaming && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {msg.followUpSuggestions.map((sugg) => (
                              <button
                                key={sugg}
                                type="button"
                                onClick={() => sendPrompt(sugg)}
                                className="rounded-lg border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#071830]/60 hover:bg-white transition-colors dark:border-[#B57E42]/40 dark:bg-[#101F30] dark:text-[#F4E7D3] dark:hover:border-[#B57E42]/60"
                              >
                                {sugg}
                              </button>
                            ))}
                          </div>
                        )}
                    </article>
                  );
                })
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/35 bg-red-50 dark:bg-red-950/35 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3"
                >
                  <span>{errorMsg}</span>
                  <button
                    type="button"
                    onClick={() => setErrorMsg('')}
                    className="text-xs font-semibold underline shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          </div>

          {/* Jump to latest floating control when user scrolled up */}
          {showJumpToBottom && (
            <button
              type="button"
              onClick={() => {
                userScrolledUpRef.current = false;
                scrollToLatest(true);
              }}
              className="absolute bottom-24 right-6 z-20 inline-flex items-center gap-1.5 rounded-full border border-[#B57E42]/65 dark:border-[#B57E42]/40 bg-[#DFC399] dark:bg-[#101F30] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#F4E7D3] shadow-lg hover:border-[#071830]"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              Latest
            </button>
          )}

          {/* Bottom-Anchored Composer */}
          <div className="border-t border-[#B57E42]/65 bg-[#DFC399] rp-holo-chrome p-3 sm:p-4">
            <div className="mx-auto max-w-[900px]">
              {attachment && (
                <div className="mb-2 flex items-center justify-between rounded-lg border border-[#B57E42]/35 bg-[#D2B07E]/45 dark:bg-[#B57E42]/20 px-3 py-1.5 text-xs text-slate-700 dark:text-[#F4E7D3]">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <FileText className="h-3.5 w-3.5 text-[#071830] dark:text-[#DFC399]" />
                    Attached file: <strong>{attachment.name}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    aria-label="Remove attachment"
                    className="p-0.5 text-slate-400 hover:text-red-500"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt,.md,.csv,.json"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingFile || streaming}
                  title="Attach PDF, CSV, JSON, TXT, or Markdown document"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:border-[#B57E42]/40 dark:text-[#F4E7D3] dark:hover:bg-[#1B3252]"
                >
                  <Paperclip className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={handleVoiceInput}
                  disabled={streaming}
                  title="Voice input"
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                    listening
                      ? 'border-red-500 bg-red-500/10 text-red-500'
                      : 'border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-[#B57E42]/40 dark:text-[#F4E7D3] dark:hover:bg-[#1B3252]'
                  }`}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>

                <div className="flex-1">
                  <label htmlFor="chat-composer" className="sr-only">
                    Ask ResearchPilot AI anything
                  </label>
                  <textarea
                    id="chat-composer"
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void sendPrompt(input);
                      }
                    }}
                    placeholder="Ask anything — code, math, charts, Mermaid diagrams, document analysis, live web updates, or college admissions..."
                    className="max-h-40 min-h-[42px] w-full resize-y rounded-xl border border-[#B57E42]/65 bg-[#F4E7D3] px-3.5 py-2.5 text-sm text-[#071830] placeholder:text-[#475E7A] focus:border-[#071830] focus:outline-none focus:ring-2 focus:ring-[#B57E42]/35 dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-[#F4E7D3] dark:placeholder:text-[#E9D4B5]/60"
                  />
                </div>

                <select
                  aria-label="Response language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as 'en' | 'te' | 'hi')}
                  className="hidden sm:block h-10 rounded-xl border border-[#B57E42]/65 bg-[#F4E7D3] px-2.5 text-xs font-medium dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-[#F4E7D3]"
                >
                  <option value="en">EN</option>
                  <option value="te">తెలుగు</option>
                  <option value="hi">हिन्दी</option>
                </select>

                {streaming ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 whitespace-nowrap"
                  >
                    <Square className="h-3.5 w-3.5" /> Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => sendPrompt(input)}
                    disabled={!input.trim()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#071830] px-4 text-sm font-semibold text-white hover:bg-[#101F30] disabled:opacity-45 whitespace-nowrap"
                  >
                    <Send className="h-4 w-4" /> Send
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Evidence & Citations Drawer */}
      {drawerCitations && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Evidence sources drawer"
        >
          <div className="flex h-full w-full max-w-lg flex-col bg-[#DFC399] p-6 shadow-2xl dark:bg-[#101F30] dark:border-l dark:border-[#B57E42]/40">
            <div className="flex items-center justify-between border-b border-[#B57E42]/65 dark:border-[#B57E42]/40 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                  Sources &amp; Citations ({drawerCitations.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#E9D4B5]/75">
                  Verified citations with publication &amp; retrieval metadata.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerCitations(null)}
                aria-label="Close evidence drawer"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1B3252]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-3 overflow-y-auto">
              {drawerCitations.map((cit, cIdx) => {
                const isLiveWeb = cit.verificationStatus === 'live_web_verified';
                return (
                  <div
                    key={`${cit.chunkId}-${cIdx}`}
                    className="rounded-xl border border-[#B57E42]/65 bg-[#F4E7D3] p-4 text-xs dark:border-[#B57E42]/40 dark:bg-[#101F30]/85"
                  >
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">{cit.title}</p>
                    <p className="mt-0.5 font-medium text-[#071830] dark:text-[#DFC399]">
                      {isLiveWeb ? 'Live Web Search Source' : `Section: ${cit.heading} · Page ${cit.pageNumber}`}
                    </p>
                    <p className="mt-2 leading-relaxed text-slate-600 dark:text-[#F4E7D3]">{cit.content}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#B57E42]/65 dark:border-[#B57E42]/40 pt-2 text-[11px] text-slate-500 dark:text-[#E9D4B5]/75">
                      <span>Status: {formatVerificationLabel(cit.verificationStatus)}</span>
                      <span>Cycle: {cit.academicYear}</span>
                      {cit.publishedDate && (
                        <span>{isLiveWeb ? 'Retrieved' : 'Published'}: {cit.publishedDate.slice(0, 10)}</span>
                      )}
                      {isSafeHttpUrl(cit.officialUrl) && (
                        <a
                          href={cit.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-auto inline-flex items-center gap-1 font-semibold text-[#071830] dark:text-[#DFC399] hover:underline"
                        >
                          Open Source <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 border-t border-[#B57E42]/65 dark:border-[#B57E42]/40 pt-3 flex items-center justify-between text-xs">
              <Link
                to="/knowledge"
                onClick={() => setDrawerCitations(null)}
                className="font-semibold text-[#071830] dark:text-[#DFC399] hover:underline"
              >
                Open Knowledge Center &amp; RAG Index →
              </Link>
              <button
                type="button"
                onClick={() => setDrawerCitations(null)}
                className="rounded-lg border border-[#B57E42]/65 dark:border-[#B57E42]/40 px-3 py-1.5 font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
