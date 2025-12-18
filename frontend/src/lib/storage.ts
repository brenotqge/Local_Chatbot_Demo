import { Conversation } from '../types';

const STORAGE_KEY = 'conversations';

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