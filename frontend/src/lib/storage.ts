import { Conversation } from '../types';

const STORAGE_KEY = 'conversations';
const USER_ID_KEY = 'local_user_id';

export function loadConversations(): Conversation[] {
  if (typeof localStorage === 'undefined') {
    return [];
  }
  const data = localStorage.getItem(STORAGE_KEY);
  if (!data) return [];
  try {
    return JSON.parse(data) as Conversation[];
  } catch (e) {
    console.error('Failed to parse conversations from storage', e);
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && (crypto as any).randomUUID) {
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