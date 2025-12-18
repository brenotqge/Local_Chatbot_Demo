import React from 'react';
import { Message } from '../types';
import MessageList from './MessageList';

interface ChatWindowProps {
  messages: Message[];
  isStreaming: boolean;
}

/**
 * ChatWindow composes the MessageList and optionally displays a typing
 * indicator when an assistant response is streaming. It occupies all
 * available vertical space inside the main chat panel.
 */
const ChatWindow: React.FC<ChatWindowProps> = ({ messages, isStreaming }) => {
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <MessageList messages={messages} isStreaming={isStreaming} />
      {isStreaming && (
        <div className="p-4 text-sm text-gray-500">Assistant is typing…</div>
      )}
    </div>
  );
};

export default ChatWindow;