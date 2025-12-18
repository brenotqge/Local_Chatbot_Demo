import React from 'react';
import { Conversation } from '../types';

interface ChatHeaderProps {
  /** The current conversation; may be undefined if none selected. */
  conversation?: Conversation;
  /** Whether the backend is reachable. */
  backendOnline: boolean;
  /** Toggle function to open the documents drawer. */
  onOpenDocuments: () => void;
}

/**
 * ChatHeader displays the title of the current conversation, the
 * RAG status (enabled/disabled) and a simple backend status. It
 * includes a button to open the documents drawer. This component
 * intentionally does not allow editing the conversation title; that
 * functionality is provided in the sidebar.
 */
const ChatHeader: React.FC<ChatHeaderProps> = ({
  conversation,
  backendOnline,
  onOpenDocuments,
}) => {
  const title = conversation?.title || 'Untitled';
  // Backend decides RAG automatically. We surface whether this session has documents indexed.
  const hasDocs = (conversation?.documents?.length || 0) > 0;
  const ragStatus = hasDocs ? 'RAG auto (docs indexed)' : 'Direct chat (no docs)';
  const backendStatus = backendOnline ? 'Online' : 'Offline';

  return (
    <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3 bg-primary">
      <div className="flex flex-col">
        <span className="font-semibold text-base truncate" title={title}>{title}</span>
        <span className="text-xs text-gray-500">{ragStatus}</span>
      </div>
      <div className="flex items-center space-x-4">
        <span
          className={`flex items-center text-xs ${
            backendOnline ? 'text-green-600' : 'text-red-600'
          }`}
        >
          ● {backendStatus}
        </span>
        <button
          onClick={onOpenDocuments}
          className="rounded px-2 py-1 text-sm bg-gray-100 hover:bg-gray-200 border border-gray-300"
        >
          Documents
        </button>
      </div>
    </div>
  );
};

export default ChatHeader;