import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export type ActiveAIProvider = 'openrouter' | 'gemini' | 'groq' | 'local_fallback';
export type ProviderTaskProfile = 'fast' | 'balanced' | 'coding_math' | 'deep_research';

export interface ProviderStatus {
  activeProvider: ActiveAIProvider;
  textGenerationProvider: ActiveAIProvider;
  reasoningModel: string;
  fastModel: string;
  availableModels: string[];
  hasOpenRouterKey: boolean;
  hasGeminiKey: boolean;
  hasGroqKey: boolean;
  liveWebSearchSupported: boolean;
  liveWebSearchProvider: 'gemini_google_search' | 'none';
}

export interface WebGroundingSource {
  title: string;
  uri: string;
}

const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_OPENROUTER_MODEL = 'meta-llama/llama-3.3-70b-instruct';
const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

let cachedGroqModels: { models: string[]; fetchedAt: number } | null = null;

/**
 * Normalizes OPENROUTER_MODEL if a full OpenRouter web URL was pasted into .env
 * (e.g. "https://openrouter.ai/meta-llama/llama-3.3-70b-instruct:free?utm_source=..."
 *  -> "meta-llama/llama-3.3-70b-instruct:free").
 */
export function normalizeOpenRouterModelId(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_OPENROUTER_MODEL;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const path = parsed.pathname.replace(/^\/+/, '').replace(/^models\//i, '').replace(/\/+$/, '');
      if (path.includes('/')) return path;
    } catch {
      // fall through
    }
  }
  return trimmed.split('?')[0].trim() || DEFAULT_OPENROUTER_MODEL;
}

function getOpenRouterConfig() {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim() || '';
  const baseUrl = (process.env.OPENROUTER_BASE_URL?.trim() || DEFAULT_OPENROUTER_BASE_URL).replace(/\/+$/, '');
  const model = normalizeOpenRouterModelId(process.env.OPENROUTER_MODEL);
  return { apiKey, baseUrl, model };
}

function resolveConfiguredProvider(): ActiveAIProvider {
  const explicit = (process.env.AI_PROVIDER || '').trim().toLowerCase();
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());

  if (explicit === 'openrouter') return 'openrouter';
  if (explicit === 'gemini') return hasGemini ? 'gemini' : 'local_fallback';
  if (explicit === 'groq') return hasGroq ? 'groq' : 'local_fallback';

  if (hasOpenRouter) return 'openrouter';
  if (hasGemini) return 'gemini';
  if (hasGroq) return 'groq';
  return 'local_fallback';
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isSafeHttpUri(uri: string | undefined | null): uri is string {
  if (!uri) return false;
  try {
    const parsed = new URL(uri);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function parseOpenRouterError(status: number, rawBody: string, model: string): string {
  let apiMessage = '';
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { message?: string; metadata?: { raw?: string } };
      message?: string;
    };
    apiMessage = parsed.error?.metadata?.raw || parsed.error?.message || parsed.message || '';
  } catch {
    apiMessage = rawBody.slice(0, 220);
  }

  if (status === 401 || status === 403) {
    return `OpenRouter authentication failed (${status}). Check OPENROUTER_API_KEY in your server .env.`;
  }
  if (status === 402) {
    return `OpenRouter credit or quota limit reached for ${model}. ${apiMessage}`.trim();
  }
  if (status === 404) {
    return `OpenRouter model "${model}" is unavailable or not found (${status}). Verify OPENROUTER_MODEL. ${apiMessage}`.trim();
  }
  if (status === 429) {
    return `OpenRouter rate limit reached for ${model}. Please wait a few seconds and retry.`;
  }
  if (status === 502 || status === 503 || status === 504) {
    return `OpenRouter upstream provider for ${model} is temporarily unavailable (${status}). Please retry shortly.`;
  }
  return apiMessage
    ? `OpenRouter error (${status}): ${apiMessage.slice(0, 240)}`
    : `OpenRouter request failed with HTTP ${status}.`;
}

function parseGeminiError(err: unknown): {
  is429: boolean;
  is503: boolean;
  isAuthError: boolean;
  status?: number;
  cleanMessage: string;
} {
  const status = (err as { status?: number })?.status;
  const raw = err instanceof Error ? err.message : String(err);
  const is429 = status === 429 || /\b429\b|RESOURCE_EXHAUSTED|exceeded your current quota/i.test(raw);
  const is503 = status === 503 || /\b503\b|UNAVAILABLE|high demand/i.test(raw);
  const isAuthError = status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw);

  if (isAuthError) {
    return {
      is429: false,
      is503: false,
      isAuthError: true,
      status: status || 403,
      cleanMessage: 'Please check your Gemini API key in Settings > Secrets.',
    };
  }
  if (is429) {
    return {
      is429: true,
      is503: false,
      isAuthError: false,
      status: 429,
      cleanMessage:
        'Live Gemini request quota reached temporarily. Please wait a few seconds and retry.',
    };
  }
  if (is503) {
    return {
      is429: false,
      is503: true,
      isAuthError: false,
      status: 503,
      cleanMessage: 'The Gemini service is experiencing temporary high demand. Please retry in a moment.',
    };
  }
  return {
    is429: false,
    is503: false,
    isAuthError: false,
    status,
    cleanMessage: raw.length > 220 ? `${raw.slice(0, 220)}...` : raw,
  };
}

function extractGroundingSources(
  candidate: unknown,
  seen: Set<string>,
  onNewSource?: (src: WebGroundingSource) => void
): WebGroundingSource[] {
  const found: WebGroundingSource[] = [];
  const meta = (
    candidate as {
      groundingMetadata?: { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> };
    }
  )?.groundingMetadata;
  const chunks = meta?.groundingChunks;
  if (!Array.isArray(chunks)) return found;

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    if (!isSafeHttpUri(uri) || seen.has(uri)) continue;
    seen.add(uri);
    let title = (chunk?.web?.title || '').trim();
    if (!title) {
      try {
        title = new URL(uri).hostname.replace(/^www\./, '');
      } catch {
        title = 'Official Web Source';
      }
    }
    const item: WebGroundingSource = { title, uri };
    found.push(item);
    onNewSource?.(item);
  }
  return found;
}

async function discoverGroqModels(): Promise<string[]> {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) return [];
  if (cachedGroqModels && Date.now() - cachedGroqModels.fetchedAt < 5 * 60 * 1000) {
    return cachedGroqModels.models;
  }
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${groqKey}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { data?: Array<{ id: string }> };
    const models = (data.data || []).map((m) => m.id).filter(Boolean);
    cachedGroqModels = { models, fetchedAt: Date.now() };
    return models;
  } catch {
    return [];
  }
}

export async function getProviderStatus(): Promise<ProviderStatus> {
  const hasOpenRouterKey = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasGroqKey = Boolean(process.env.GROQ_API_KEY?.trim());
  const activeProvider = resolveConfiguredProvider();

  const liveWebSearchSupported = hasGeminiKey;
  const liveWebSearchProvider: 'gemini_google_search' | 'none' = hasGeminiKey
    ? 'gemini_google_search'
    : 'none';

  if (activeProvider === 'openrouter') {
    const { model } = getOpenRouterConfig();
    return {
      activeProvider: 'openrouter',
      textGenerationProvider: 'openrouter',
      reasoningModel: model,
      fastModel: model,
      availableModels: [model],
      hasOpenRouterKey,
      hasGeminiKey,
      hasGroqKey,
      liveWebSearchSupported,
      liveWebSearchProvider,
    };
  }

  if (activeProvider === 'gemini' && hasGeminiKey) {
    return {
      activeProvider: 'gemini',
      textGenerationProvider: 'gemini',
      reasoningModel: GEMINI_PRIMARY_MODEL,
      fastModel: GEMINI_FALLBACK_MODEL,
      availableModels: [GEMINI_PRIMARY_MODEL, GEMINI_FALLBACK_MODEL],
      hasOpenRouterKey,
      hasGeminiKey,
      hasGroqKey,
      liveWebSearchSupported: true,
      liveWebSearchProvider: 'gemini_google_search',
    };
  }

  if (activeProvider === 'groq' && hasGroqKey) {
    const groqModels = await discoverGroqModels();
    const preferredReasoning = process.env.GROQ_REASONING_MODEL || 'openai/gpt-oss-120b';
    const reasoningModel = groqModels.includes(preferredReasoning)
      ? preferredReasoning
      : groqModels.find((m) => /gpt-oss|llama-3\.3-70b|qwen/i.test(m)) || groqModels[0] || preferredReasoning;
    const fastModel =
      process.env.GROQ_FAST_MODEL ||
      groqModels.find((m) => /8b|instant|mini/i.test(m)) ||
      reasoningModel;

    return {
      activeProvider: 'groq',
      textGenerationProvider: 'groq',
      reasoningModel,
      fastModel,
      availableModels: groqModels.length > 0 ? groqModels : [reasoningModel],
      hasOpenRouterKey,
      hasGeminiKey,
      hasGroqKey,
      liveWebSearchSupported,
      liveWebSearchProvider,
    };
  }

  return {
    activeProvider: 'local_fallback',
    textGenerationProvider: 'local_fallback',
    reasoningModel: 'local-verified-search',
    fastModel: 'local-rule-router',
    availableModels: ['local-verified-search'],
    hasOpenRouterKey,
    hasGeminiKey,
    hasGroqKey,
    liveWebSearchSupported,
    liveWebSearchProvider,
  };
}

export interface StreamGenerationParams {
  systemInstruction: string;
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  enableWebSearch?: boolean;
  enableUrlContext?: boolean;
  taskProfile?: ProviderTaskProfile;
  timeoutMs?: number;
  onChunk: (chunkText: string) => void;
  onWebSource?: (source: WebGroundingSource) => void;
  signal?: AbortSignal;
}

function buildOpenAICompatibleMessages(
  systemInstruction: string,
  prompt: string,
  history?: Array<{ role: 'user' | 'assistant'; content: string }>
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: systemInstruction },
  ];

  const cleanHistory = (history || []).filter(
    (m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim().length > 0
  );

  if (cleanHistory.length > 12) {
    const older = cleanHistory.slice(0, cleanHistory.length - 10);
    const recent = cleanHistory.slice(-10);
    const summaryText = older
      .map((m) => `- ${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.replace(/\s+/g, ' ').slice(0, 180)}`)
      .join('\n');
    messages.push({
      role: 'system',
      content: `Summary of earlier turns in this conversation (${older.length} messages):\n${summaryText}`,
    });
    for (const h of recent) {
      messages.push({ role: h.role, content: h.content.slice(0, 4000) });
    }
  } else {
    for (const h of cleanHistory) {
      messages.push({ role: h.role, content: h.content.slice(0, 4000) });
    }
  }

  messages.push({ role: 'user', content: prompt });
  return messages;
}

function buildCompactHistoryTranscript(
  history?: Array<{ role: 'user' | 'assistant'; content: string }>
): string {
  if (!history || history.length === 0) return '';
  if (history.length <= 10) {
    return history
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 1800)}`)
      .join('\n\n');
  }
  const older = history.slice(0, history.length - 8);
  const recent = history.slice(-8);
  const olderSummary = older
    .map((m) => `- ${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.replace(/\s+/g, ' ').slice(0, 180)}`)
    .join('\n');
  const recentText = recent
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 1800)}`)
    .join('\n\n');
  return `Earlier Conversation Summary (${older.length} prior turns):\n${olderSummary}\n\nRecent Turns:\n${recentText}`;
}

function createCombinedAbortSignal(userSignal?: AbortSignal, timeoutMs = 90000): {
  signal: AbortSignal;
  cleanup: () => void;
  didTimeout: () => boolean;
} {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('Request timed out'));
  }, timeoutMs);

  const onUserAbort = () => {
    controller.abort(new DOMException('Generation stopped by user', 'AbortError'));
  };

  if (userSignal) {
    if (userSignal.aborted) {
      clearTimeout(timer);
      controller.abort(new DOMException('Generation stopped by user', 'AbortError'));
    } else {
      userSignal.addEventListener('abort', onUserAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      userSignal?.removeEventListener('abort', onUserAbort);
    },
    didTimeout: () => timedOut,
  };
}

async function streamOpenRouterResponse(params: StreamGenerationParams): Promise<{
  fullText: string;
  modelUsed: string;
  provider: 'openrouter';
  webSources: WebGroundingSource[];
  usedWebSearch: boolean;
}> {
  const { apiKey, baseUrl, model } = getOpenRouterConfig();
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is missing in server .env. Add your OpenRouter key and restart the server.');
  }

  const endpoint = `${baseUrl}/chat/completions`;
  const messages = buildOpenAICompatibleMessages(params.systemInstruction, params.prompt, params.history);
  const temperature =
    params.taskProfile === 'coding_math' ? 0.2 : params.taskProfile === 'deep_research' ? 0.35 : 0.45;
  const timeoutMs = params.timeoutMs ?? 90000;
  const { signal, cleanup, didTimeout } = createCombinedAbortSignal(params.signal, timeoutMs);

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
        'X-Title': 'ResearchPilot AI',
      },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        temperature,
        max_tokens: 4096,
      }),
      signal,
    });

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(parseOpenRouterError(resp.status, errBody, model));
    }

    if (!resp.body) {
      throw new Error(`OpenRouter (${model}) returned an empty stream body.`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let resolvedModel = model;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (params.signal?.aborted) {
        throw new DOMException('Generation stopped by user', 'AbortError');
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(':')) continue;
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;

        let parsed: {
          model?: string;
          error?: { message?: string; code?: number };
          choices?: Array<{
            delta?: { content?: string | null };
            message?: { content?: string | null };
            finish_reason?: string | null;
          }>;
        };
        try {
          parsed = JSON.parse(payload);
        } catch {
          continue;
        }

        if (parsed.error?.message) {
          throw new Error(`OpenRouter stream error (${model}): ${parsed.error.message}`);
        }
        if (parsed.model) {
          resolvedModel = parsed.model;
        }
        const delta = parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          fullText += delta;
          params.onChunk(delta);
        }
      }
    }

    // Flush any remaining trailing SSE line
    const trailing = buffer.trim();
    if (trailing.startsWith('data:')) {
      const payload = trailing.slice(5).trim();
      if (payload && payload !== '[DONE]') {
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string | null } }>;
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            fullText += delta;
            params.onChunk(delta);
          }
        } catch {
          // ignore trailing incomplete frame
        }
      }
    }

    if (!fullText.trim()) {
      throw new Error(`OpenRouter model "${model}" returned an empty response. Please retry.`);
    }

    return {
      fullText,
      modelUsed: resolvedModel,
      provider: 'openrouter',
      webSources: [],
      usedWebSearch: false,
    };
  } catch (err) {
    if (params.signal?.aborted) {
      throw new DOMException('Generation stopped by user', 'AbortError');
    }
    if (didTimeout()) {
      throw new Error(`OpenRouter request timed out after ${Math.round(timeoutMs / 1000)}s for ${model}. Please retry.`);
    }
    throw err;
  } finally {
    cleanup();
  }
}

export async function streamAIResponse(params: StreamGenerationParams): Promise<{
  fullText: string;
  modelUsed: string;
  provider: ActiveAIProvider;
  webSources: WebGroundingSource[];
  usedWebSearch: boolean;
}> {
  const activeProvider = resolveConfiguredProvider();

  // Primary OpenRouter path — strictly honors configured OPENROUTER_MODEL without silently switching models
  if (activeProvider === 'openrouter') {
    return streamOpenRouterResponse(params);
  }

  // Gemini path (only when AI_PROVIDER=gemini or OpenRouter is not configured)
  const ai = activeProvider === 'gemini' ? createGeminiClient() : null;
  const taskProfile: ProviderTaskProfile = params.taskProfile || 'balanced';

  if (ai) {
    const historyTranscript = buildCompactHistoryTranscript(params.history);
    const fullPrompt = historyTranscript
      ? `Previous Conversation Context:\n${historyTranscript}\n\nCurrent Turn:\n${params.prompt}`
      : params.prompt;

    const wantWebSearch = params.enableWebSearch === true;
    const hasUrlInPrompt = /https?:\/\/[^\s]+/i.test(params.prompt);
    const wantUrlContext = Boolean(params.enableUrlContext ?? (wantWebSearch && hasUrlInPrompt));

    const buildTools = (withWeb: boolean, withUrl: boolean) => {
      const tools: Array<Record<string, unknown>> = [];
      if (withWeb) tools.push({ googleSearch: {} });
      if (withUrl) tools.push({ urlContext: {} });
      return tools.length > 0 ? tools : undefined;
    };

    const primaryThinkingLevel =
      taskProfile === 'coding_math' || taskProfile === 'deep_research'
        ? ThinkingLevel.MEDIUM
        : ThinkingLevel.LOW;

    const attempts: Array<{
      model: string;
      withWeb: boolean;
      withUrl: boolean;
      thinkingLevel?: ThinkingLevel;
    }> = [];

    if (wantWebSearch || wantUrlContext) {
      attempts.push({
        model: GEMINI_PRIMARY_MODEL,
        withWeb: wantWebSearch,
        withUrl: wantUrlContext,
        thinkingLevel: primaryThinkingLevel,
      });
      attempts.push({ model: GEMINI_FALLBACK_MODEL, withWeb: wantWebSearch, withUrl: wantUrlContext });
      attempts.push({ model: GEMINI_FALLBACK_MODEL, withWeb: false, withUrl: false });
    } else if (taskProfile === 'fast') {
      attempts.push({ model: GEMINI_FALLBACK_MODEL, withWeb: false, withUrl: false });
      attempts.push({ model: GEMINI_PRIMARY_MODEL, withWeb: false, withUrl: false, thinkingLevel: ThinkingLevel.LOW });
    } else {
      attempts.push({ model: GEMINI_PRIMARY_MODEL, withWeb: false, withUrl: false, thinkingLevel: primaryThinkingLevel });
      attempts.push({ model: GEMINI_FALLBACK_MODEL, withWeb: false, withUrl: false });
    }

    const timeoutMs = params.timeoutMs ?? 90000;
    const deadline = Date.now() + timeoutMs;

    let lastError: unknown;
    for (const step of attempts) {
      try {
        if (params.signal?.aborted) {
          throw new DOMException('Generation stopped by user', 'AbortError');
        }
        const tools = buildTools(step.withWeb, step.withUrl);
        const responseStream = await ai.models.generateContentStream({
          model: step.model,
          contents: fullPrompt,
          config: {
            systemInstruction: params.systemInstruction,
            ...(step.thinkingLevel ? { thinkingConfig: { thinkingLevel: step.thinkingLevel } } : {}),
            ...(tools ? { tools } : {}),
          },
        });

        let fullText = '';
        const seenUris = new Set<string>();
        const webSources: WebGroundingSource[] = [];

        for await (const chunk of responseStream) {
          if (params.signal?.aborted) {
            throw new DOMException('Generation stopped by user', 'AbortError');
          }
          if (Date.now() > deadline) {
            throw new Error('Request timed out while streaming response. Partial output preserved.');
          }
          const cand = chunk.candidates?.[0];
          if (cand) {
            const newlyFound = extractGroundingSources(cand, seenUris, params.onWebSource);
            if (newlyFound.length > 0) webSources.push(...newlyFound);
          }
          const textPart = chunk.text;
          if (textPart) {
            fullText += textPart;
            params.onChunk(textPart);
          }
        }
        return {
          fullText,
          modelUsed: tools ? `${step.model} + live-web` : step.model,
          provider: 'gemini',
          webSources,
          usedWebSearch: Boolean(tools && step.withWeb),
        };
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastError = err;
        const info = parseGeminiError(err);
        if (info.isAuthError) break;
      }
    }

    const finalErr = parseGeminiError(lastError);
    throw new Error(finalErr.cleanMessage);
  }

  // Groq path (only when AI_PROVIDER=groq or Groq is the sole configured provider)
  if (activeProvider === 'groq' && process.env.GROQ_API_KEY?.trim()) {
    const status = await getProviderStatus();
    const messages = buildOpenAICompatibleMessages(params.systemInstruction, params.prompt, params.history);
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.GROQ_API_KEY.trim()}`,
      },
      body: JSON.stringify({
        model: status.reasoningModel,
        messages,
        stream: true,
      }),
      signal: params.signal,
    });

    if (resp.ok && resp.body) {
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              fullText += delta;
              params.onChunk(delta);
            }
          } catch {
            // ignore partial JSON frames
          }
        }
      }
      return {
        fullText,
        modelUsed: status.reasoningModel,
        provider: 'groq',
        webSources: [],
        usedWebSearch: false,
      };
    }
    throw new Error(`Groq API failed with HTTP ${resp.status}.`);
  }

  throw new Error('NO_AI_PROVIDER_CONFIGURED');
}

/**
 * Dedicated Live Web Search capability powered by Gemini Google Search Grounding
 * (kept clearly distinct from OpenRouter Meta Llama text generation).
 */
export async function runLiveWebGroundedQuery(params: {
  prompt: string;
  systemInstruction: string;
  enableUrlContext?: boolean;
}): Promise<{
  text: string;
  webSources: WebGroundingSource[];
  modelUsed: string;
  fetchedAt: string;
  usedLiveWebSearch: boolean;
}> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is required for live web search grounding.');
  }

  const attempts: Array<{ model: string; withWeb: boolean; withUrl: boolean; useThinkingLow: boolean }> = [
    { model: GEMINI_PRIMARY_MODEL, withWeb: true, withUrl: Boolean(params.enableUrlContext), useThinkingLow: true },
    { model: GEMINI_FALLBACK_MODEL, withWeb: true, withUrl: Boolean(params.enableUrlContext), useThinkingLow: false },
  ];

  let lastError: unknown;
  for (const step of attempts) {
    try {
      const tools: Array<Record<string, unknown>> = [];
      if (step.withWeb) tools.push({ googleSearch: {} });
      if (step.withUrl) tools.push({ urlContext: {} });

      const response = await ai.models.generateContent({
        model: step.model,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          ...(step.useThinkingLow ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          ...(tools.length > 0 ? { tools } : {}),
        },
      });
      const seen = new Set<string>();
      const webSources = extractGroundingSources(response.candidates?.[0], seen);
      return {
        text: (response.text || '').trim(),
        webSources,
        modelUsed: `${step.model} + live-web`,
        fetchedAt: new Date().toISOString(),
        usedLiveWebSearch: step.withWeb,
      };
    } catch (err) {
      lastError = err;
      const info = parseGeminiError(err);
      if (info.isAuthError) break;
    }
  }

  const finalErr = parseGeminiError(lastError);
  throw new Error(finalErr.cleanMessage);
}
