import { Source, Document } from '../types';
import { getOrCreateUserId } from './storage';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

interface ChatResponse {
  answer: string;
  sources: Source[];
}

async function parseJsonOrThrow(res: Response): Promise<any> {
  const ct = res.headers.get('content-type') || '';
  const text = await res.text();

  if (!text) return null;

  // Prefer proper JSON responses
  if (ct.includes('application/json')) {
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`Invalid JSON (content-type=application/json). Body: ${text.slice(0, 300)}`);
    }
  }

  // Fallback: try parse if it "looks" like JSON
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      // fall through
    }
  }

  // Non-JSON response (HTML error page, proxy error, traceback, etc.)
  throw new Error(`Expected JSON but got content-type="${ct}". Body: ${text.slice(0, 300)}`);
}

function buildChatBody(conversationId: string, message: string, docGroups?: string[]) {
  const userId = getOrCreateUserId();
  const body: any = {
    message,
    user_id: userId,
    session_id: conversationId,
    history: [] as any[],
  };

  // If provided, send selection explicitly:
  // - [] means "use none" (direct)
  // - non-empty means "use only these"
  if (docGroups !== undefined) {
    body.doc_groups = docGroups;
  }

  return body;
}


export async function chat(conversationId: string, message: string, docGroups?: string[]): Promise<ChatResponse> {
  const res = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildChatBody(conversationId, message, docGroups)),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Server returned ${res.status}. ${errBody.slice(0, 300)}`);
  }

  return (await parseJsonOrThrow(res)) as ChatResponse;
}

/**
 * Streaming chat (SSE).
 * Yields tokens; returns sources at the end.
 */
export async function* chatStream(
  conversationId: string,
  message: string,
  docGroups?: string[],
): AsyncGenerator<string, { sources: Source[] }, undefined> {
  const response = await fetch(`${API_BASE}/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(buildChatBody(conversationId, message, docGroups)),
  });

  if (!response.ok || !response.body) {
    const errBody = await response.text().catch(() => '');
    throw new Error(`Streaming not supported: ${response.status}. ${errBody.slice(0, 300)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');

  let buffer = '';
  let sources: Source[] = [];

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    // SSE events separated by blank line
    let sepIndex: number;
    while ((sepIndex = buffer.indexOf('\n\n')) >= 0) {
      const rawEvent = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);

      const event = rawEvent.trim();
      if (!event) continue;

      const lines = event.split('\n');
      let eventType = '';
      let data = '';

      for (const line of lines) {
        const idx = line.indexOf(':');
        if (idx < 0) continue;

        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trimStart(); // preserve spaces in data

        if (key === 'event') eventType = val.trim();
        if (key === 'data') {
          // SSE allows multiple data lines; join with newline
          data += (data ? '\n' : '') + val;
        }
      }

      if (eventType === 'token') {
        // IMPORTANT: backend tokenization may be word-based; we add a space
        // so UI doesn't show "everysentencetogether".
        // If your backend later streams true tokens (including spaces),
        // remove this and just yield `data`.
        yield data + ' ';
      } else if (eventType === 'sources') {
        try {
          sources = JSON.parse(data);
        } catch {
          // ignore
        }
      } else if (eventType === 'done') {
        return { sources };
      }
    }
  }

  return { sources };
}

// Document API functions
export async function uploadDocuments(conversationId: string, files: File[]): Promise<any> {
  const userId = getOrCreateUserId();
  const form = new FormData();
  for (const file of files) form.append('files', file, file.name);

  const query = new URLSearchParams({
    user_id: userId,
    session_id: conversationId,
  });

  const res = await fetch(`${API_BASE}/docs/upload?${query.toString()}`, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Upload failed: ${res.status}. ${errBody.slice(0, 300)}`);
  }

  return await parseJsonOrThrow(res);
}

export async function getDocuments(conversationId: string, scope: 'session' | 'user' = 'user'): Promise<Document[]> {
  const userId = getOrCreateUserId();
  const query = new URLSearchParams({
    user_id: userId,
    session_id: conversationId,
    scope,
  });

  const res = await fetch(`${API_BASE}/docs?${query.toString()}`);

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Failed to fetch documents: ${res.status}. ${errBody.slice(0, 300)}`);
  }

  const data = await parseJsonOrThrow(res);

  // Support either {documents:[...]} (recommended) or direct array [...]
  if (Array.isArray(data)) return data as Document[];
  if (data && Array.isArray(data.documents)) return data.documents as Document[];

  // If backend changed shape, fail loudly with context
  throw new Error(`Unexpected /docs response shape: ${JSON.stringify(data).slice(0, 300)}`);
}

export async function deleteDocument(docId: string): Promise<any> {
  const res = await fetch(`${API_BASE}/docs/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Failed to delete document: ${res.status}. ${errBody.slice(0, 300)}`);
  }

  return await parseJsonOrThrow(res);
}

export async function reindexDocuments(conversationId: string): Promise<any> {
  const userId = getOrCreateUserId();
  const query = new URLSearchParams({
    user_id: userId,
    session_id: conversationId,
  });

  const res = await fetch(`${API_BASE}/docs/reindex?${query.toString()}`, {
    method: 'POST',
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Failed to reindex documents: ${res.status}. ${errBody.slice(0, 300)}`);
  }

  return await parseJsonOrThrow(res);
}

export async function checkBackend(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/health`);
    return res.ok;
  } catch {
    return false;
  }
}
