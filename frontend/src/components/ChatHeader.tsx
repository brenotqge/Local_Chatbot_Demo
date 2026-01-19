import React from 'react';
import { Conversation } from '../types';

interface ChatHeaderProps {
  conversation?: Conversation;
  backendOnline: boolean;
  onOpenDocuments: () => void;
}

const ChatHeader: React.FC<ChatHeaderProps> = ({ conversation, backendOnline, onOpenDocuments }) => {
  const title = conversation?.title || 'Untitled';

  return (
    <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3 bg-primary">
      <div className="min-w-0">
        <div className="font-semibold text-base truncate" title={title}>
          {title}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className={`text-xs flex items-center ${backendOnline ? 'text-green-700' : 'text-red-700'}`}>
          <span className="mr-2">{backendOnline ? '●' : '●'}</span>
          {backendOnline ? 'Online' : 'Offline'}
        </span>

        <button
          type="button"
          onClick={onOpenDocuments}
          className="rounded-lg px-3 py-1.5 text-sm bg-gray-100 hover:bg-gray-200 border border-gray-300"
        >
          Documents
        </button>
      </div>
    </div>
  );
};

export default ChatHeader;
