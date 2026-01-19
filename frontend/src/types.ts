export interface Source {
  doc_id: string;
  doc_name: string;
  snippet: string;
}

export type Role = 'user' | 'assistant' | 'system';

export interface Message {
  id: string;
  role: Role;
  content: string;
  createdAt: string;
  sources?: Source[];
}

export interface Document {
  id: string;
  name: string;
  size: number;
  status: 'pending' | 'indexed' | 'failed';
  chunks?: number;

  // NEW (client-side only)
  selected?: boolean;
}


export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  documents: Document[];
  createdAt: string;
  updatedAt: string;
}