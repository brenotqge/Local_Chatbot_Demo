import React from 'react';
import { Message } from '../types';
import MessageList from './MessageList';

interface ChatWindowProps {
  messages: Message[];
  isStreaming: boolean;
}

const ChatWindow: React.FC<ChatWindowProps> = ({ messages, isStreaming }) => {
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <MessageList messages={messages} isStreaming={isStreaming} />
    </div>
  );
};

export default ChatWindow;
