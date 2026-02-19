import { Conversation } from "../types";

const STORAGE_KEY = "conversations";
const AUTH_TOKEN_KEY = "auth_token";
const USER_ID_KEY = "user_id";

// NOTE: doc groups are now scoped to the authenticated identity.
// Since storage.ts doesn't know the user id, we key by a stable token fingerprint.
const GROUPS_KEY_PREFIX = "doc_groups_v1:";

function hasLocalStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function safeGet(key: string): string | null {
  if (!hasLocalStorage()) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore quota/security errors
  }
}

function safeRemove(key: string): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function loadConversations(): Conversation[] {
  const data = safeGet(STORAGE_KEY);
  if (!data) return [];
  try {
    return JSON.parse(data) as Conversation[];
  } catch (e) {
    console.error("Failed to parse conversations from storage", e);
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  safeSet(STORAGE_KEY, JSON.stringify(conversations));
}

export function generateId(): string {
  if (typeof crypto !== "undefined" && (crypto as any).randomUUID) {
    return (crypto as any).randomUUID();
  }
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

export function getOrCreateUserId(): string {
  if (typeof localStorage === 'undefined') {
    // SSR fallback; still return something deterministic-ish
    return generateId();
  }
  const existing = localStorage.getItem(USER_ID_KEY);
  if (existing && existing.trim()) return existing;
  const id = generateId();
  localStorage.setItem(USER_ID_KEY, id);
  return id;
}

export type DocGroup = {
  id: string;
  name: string;
  docIds: string[];
  collapsed: boolean;
};

/**
 * Create a stable-ish key for the current auth identity.
 * We avoid storing groups under a "userId" param since Phase 9 removes it.
 * This uses a short token fingerprint; if the token changes (new login), groups may reset.
 * Phase 10/11 can switch this to use `me().id` once you store it.
 */
function authIdentityKey(): string {
  const token = getAuthToken();
  if (!token) return "anon";
  // fingerprint: last 16 chars is enough for local scoping
  return token.slice(-16);
}

export function loadDocGroups(): DocGroup[] {
  try {
    const raw = safeGet(GROUPS_KEY_PREFIX + authIdentityKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DocGroup[]) : [];
  } catch {
    return [];
  }
}

export function saveDocGroups(groups: DocGroup[]) {
  safeSet(GROUPS_KEY_PREFIX + authIdentityKey(), JSON.stringify(groups));
}

/* =========================
   AUTH TOKEN
   ========================= */

export function getAuthToken(): string | null {
  return safeGet(AUTH_TOKEN_KEY);
}

export function setAuthToken(token: string) {
  safeSet(AUTH_TOKEN_KEY, token);
}

export function clearAuthToken() {
  safeRemove(AUTH_TOKEN_KEY);
}
