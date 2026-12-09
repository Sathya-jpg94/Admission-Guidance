// In-memory auth token & guest session identifier (never stored in localStorage/sessionStorage)
let memoryAuthToken: string | null = null;
const guestSessionKey = `guest-${Math.random().toString(36).slice(2, 12)}-${Date.now().toString(36)}`;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function getAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Session-Key': guestSessionKey,
    ...extra,
  };
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  return headers;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers = getAuthHeaders(
    isFormData ? {} : { 'Content-Type': 'application/json' }
  );
  if (options.headers) {
    Object.assign(headers, options.headers as Record<string, string>);
  }

  const resp = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const message = (data as { error?: string }).error || `Request failed (${resp.status})`;
    throw new Error(message);
  }
  return data as T;
}

export interface StreamHandlers {
  onMeta?: (data: { conversation_id: number }) => void;
  onIntent?: (data: { intent: string; complexity?: string; taskProfile?: string; reason?: string }) => void;
  onAgentStarted?: (data: { agent: string }) => void;
  onAgentCompleted?: (data: { agent: string; durationMs: number; summary: string; status: string }) => void;
  onRetrievalCompleted?: (data: { count: number; durationMs: number }) => void;
  onCitation?: (data: unknown) => void;
  onChunk?: (data: { text: string }) => void;
  onDone?: (data: Record<string, unknown>) => void;
  onError?: (message: string) => void;
}

export async function streamChatMessage(
  payload: Record<string, unknown>,
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const resp = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
    signal,
  });

  if (!resp.ok || !resp.body) {
    const errData = await resp.json().catch(() => ({}));
    throw new Error((errData as { error?: string }).error || `Stream failed (${resp.status})`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedTerminalEvent = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const block of parts) {
      const lines = block.split('\n');
      let eventType = 'message';
      let dataStr = '';

      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataStr += line.slice(5).trim();
        }
      }
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (eventType === 'meta') handlers.onMeta?.(parsed);
        else if (eventType === 'intent') handlers.onIntent?.(parsed);
        else if (eventType === 'agent_started') handlers.onAgentStarted?.(parsed);
        else if (eventType === 'agent_completed') handlers.onAgentCompleted?.(parsed);
        else if (eventType === 'retrieval_completed') handlers.onRetrievalCompleted?.(parsed);
        else if (eventType === 'citation') handlers.onCitation?.(parsed);
        else if (eventType === 'chunk') handlers.onChunk?.(parsed);
        else if (eventType === 'done') {
          receivedTerminalEvent = true;
          handlers.onDone?.(parsed);
        } else if (eventType === 'error') {
          receivedTerminalEvent = true;
          handlers.onError?.(parsed.message || 'Streaming error');
        }
      } catch {
        // ignore malformed partial frame
      }
    }
  }

  if (!receivedTerminalEvent && !signal?.aborted) {
    handlers.onError?.('Connection closed before response finished. Partial answer preserved.');
  }
}
