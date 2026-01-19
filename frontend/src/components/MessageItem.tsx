import React from 'react';
import ReactMarkdown from 'react-markdown';
import { Message } from '../types';

interface MessageItemProps {
  message: Message;
}

const CopyIcon = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M8 7h11v14H8z" />
    <path d="M5 17H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v1" />
  </svg>
);

const MessageItem: React.FC<MessageItemProps> = ({ message }) => {
  const isUser = message.role === 'user';
  const isAssistant = message.role === 'assistant';

  const [copied, setCopied] = React.useState(false);
  const [showSources, setShowSources] = React.useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // ignore
    }
  };

  const renderers = {
    code({ inline, className, children, ...props }: any) {
      const codeString = String(children).replace(/\n$/, '');
      return !inline ? (
        <div className="relative my-3">
          <pre className="overflow-auto rounded-xl bg-gray-100 p-3 text-sm text-gray-800" {...props}>
            <code className={className}>{codeString}</code>
          </pre>
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(codeString)}
            className="absolute top-2 right-2 text-xs bg-white hover:bg-gray-50 border border-gray-200 px-2 py-1 rounded-lg"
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
    a({ href, children }: any) {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
          {children}
        </a>
      );
    },
    p({ children }: any) {
      return <p className="my-2 leading-relaxed">{children}</p>;
    },
    ul({ children }: any) {
      return <ul className="my-2 list-disc pl-5 space-y-1">{children}</ul>;
    },
    ol({ children }: any) {
      return <ol className="my-2 list-decimal pl-5 space-y-1">{children}</ol>;
    },
  };

  // USER bubble (keep)
  if (isUser) {
    return (
      <div className="w-full flex justify-end">
        <div className="max-w-[80%] bg-userBg text-gray-800 rounded-2xl px-4 py-2 whitespace-pre-wrap text-sm">
          {message.content}
        </div>
      </div>
    );
  }

  // ASSISTANT flat (no bubble)
  if (isAssistant) {
    const hasSources = !!message.sources?.length;

    return (
      <div className="w-full">
        <div className="text-sm text-gray-900">
          <ReactMarkdown components={renderers}>{message.content}</ReactMarkdown>
        </div>

        <div className="mt-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {hasSources && (
              <button
                type="button"
                onClick={() => setShowSources((v) => !v)}
                className="text-xs text-gray-500 hover:text-gray-800"
              >
                {showSources ? 'Ocultar citações' : 'Exibir citações'} <span>{showSources ? '▾' : '▸'}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onCopy}
            disabled={!message.content}
            className="inline-flex items-center gap-2 text-xs text-gray-600 hover:text-gray-900 disabled:opacity-50"
            title={copied ? 'Copied' : 'Copy'}
          >
            <CopyIcon className="w-4 h-4" />
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {showSources && hasSources && (
          <div className="mt-3 border-t border-gray-200 pt-3">
            <div className="text-xs font-semibold mb-2 text-gray-700">Citações</div>
            <div className="space-y-2">
              {message.sources!.map((src) => (
                <div key={src.doc_id} className="text-xs text-gray-700">
                  <div className="font-medium">{src.doc_name}</div>
                  <div className="text-gray-600">{src.snippet}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // SYSTEM
  return (
    <div className="w-full">
      <div className="text-sm text-yellow-900 bg-yellow-50 border border-yellow-200 rounded-xl px-3 py-2 whitespace-pre-wrap">
        {message.content}
      </div>
    </div>
  );
};

export default MessageItem;
