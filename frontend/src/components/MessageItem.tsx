import React from 'react';
import ReactMarkdown from 'react-markdown';
import { Message } from '../types';

interface MessageItemProps {
  message: Message;
}

/**
 * MessageItem renders a single chat message. User messages are
 * displayed right-aligned with a subtle background, while assistant
 * messages use markdown rendering. Assistant messages may include
 * sources which are displayed as a list beneath the content. Code
 * blocks include a copy button to copy the contents to the clipboard.
 */
const MessageItem: React.FC<MessageItemProps> = ({ message }) => {
  const isUser = message.role === 'user';
  const containerClasses = isUser
    ? 'self-end bg-userBg text-gray-800'
    : message.role === 'assistant'
    ? 'self-start bg-assistantBg text-gray-800'
    : 'self-start bg-yellow-100 text-gray-800';

  // Custom renderer for code blocks with copy functionality.
  const renderers = {
    code({ node, inline, className, children, ...props }: any) {
      const match = /language-(\w+)/.exec(className || '');
      const codeString = String(children).replace(/\n$/, '');
      return !inline ? (
        <div className="relative my-2">
          <pre
            className="overflow-auto rounded bg-gray-100 p-2 text-sm text-gray-800"
            {...props}
          >
            <code className={className}>{codeString}</code>
          </pre>
          <button
            onClick={() => navigator.clipboard.writeText(codeString)}
            className="absolute top-1 right-1 text-xs bg-gray-200 hover:bg-gray-300 px-2 py-1 rounded"
          >
            Copy
          </button>
        </div>
      ) : (
        <code className="bg-gray-100 rounded px-1 py-0.5 font-mono text-sm" {...props}>
          {children}
        </code>
      );
    },
    // Style links to open in a new tab safely
    a({ href, children }: any) {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
          {children}
        </a>
      );
    },
  };

  return (
    <div className={`flex flex-col max-w-full my-2 ${containerClasses} p-3 rounded shadow-sm`}> 
      {isUser ? (
        <div className="whitespace-pre-wrap text-sm">{message.content}</div>
      ) : (
        <ReactMarkdown components={renderers} className="prose prose-sm max-w-none whitespace-pre-wrap">
          {message.content}
        </ReactMarkdown>
      )}
      {/* Sources section */}
      {message.role === 'assistant' && message.sources && message.sources.length > 0 && (
        <div className="mt-2 border-t border-gray-200 pt-2">
          <div className="text-xs font-semibold mb-1">Sources:</div>
          <ul className="list-disc list-inside space-y-1">
            {message.sources.map((src) => (
              <li key={src.doc_id} className="text-xs text-gray-700">
                <span className="font-medium">{src.doc_name}</span>: {src.snippet}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default MessageItem;