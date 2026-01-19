import React, { useEffect, useRef } from 'react';
import { Message } from '../types';
import MessageItem from './MessageItem';

interface MessageListProps {
  messages: Message[];
  isStreaming: boolean;
}

const TypingIndicator: React.FC = () => {
  return (
    <div className="py-3">
      <div className="inline-flex items-center gap-2 text-gray-500">
        <span className="inline-flex gap-1">
          <span className="w-2 h-2 rounded-full bg-gray-400 animate-bounce [animation-delay:-0.25s]" />
          <span className="w-2 h-2 rounded-full bg-gray-400 animate-bounce [animation-delay:-0.125s]" />
          <span className="w-2 h-2 rounded-full bg-gray-400 animate-bounce" />
        </span>
      </div>
    </div>
  );
};

const MessageList: React.FC<MessageListProps> = ({ messages, isStreaming }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, isStreaming]);

  return (
    <div ref={containerRef} className="flex-1 overflow-y-auto">
      <div className="max-w-3xl mx-auto px-4 py-6">
        <div className="space-y-5">
          {messages.map((msg) => (
            <MessageItem key={msg.id} message={msg} />
          ))}
          {isStreaming && <TypingIndicator />}
        </div>
      </div>
    </div>
  );
};

export default MessageList;
