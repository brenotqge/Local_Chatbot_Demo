import React, { useEffect, useRef } from 'react';
import { Message } from '../types';
import MessageItem from './MessageItem';

interface MessageListProps {
  messages: Message[];
  isStreaming: boolean;
}

/**
 * MessageList renders a scrollable list of messages. It automatically
 * scrolls to the bottom when new messages are appended, ensuring the
 * latest content is visible. The `isStreaming` flag can be used by
 * parent components to indicate an assistant response is in progress;
 * the list itself does not display a typing indicator, leaving that
 * responsibility to higher-level components such as ChatWindow.
 */
const MessageList: React.FC<MessageListProps> = ({ messages, isStreaming }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const div = containerRef.current;
    if (!div) return;
    // Scroll to bottom whenever messages change
    div.scrollTop = div.scrollHeight;
  }, [messages]);

  return (
    <div
      ref={containerRef}
      className="flex-1 overflow-y-auto p-4 space-y-2"
    >
      {messages.map((msg) => (
        <MessageItem key={msg.id} message={msg} />
      ))}
    </div>
  );
};

export default MessageList;