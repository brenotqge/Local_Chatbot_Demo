import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Document } from '../types';

interface ComposerProps {
  onSend: (message: string) => void;
  onUpload: (files: FileList) => void;
  disabled: boolean;

  documents: Document[];
  isUploading: boolean;
  isIndexing: boolean;
}

const PaperclipIcon = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M21 12.5l-8.5 8.5a6 6 0 0 1-8.5-8.5L12.5 4a4.5 4.5 0 0 1 6.4 6.4l-8.1 8.1a3 3 0 1 1-4.2-4.2l7.7-7.7" />
  </svg>
);

const SendIcon = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M22 2L11 13" />
    <path d="M22 2l-7 20-4-9-9-4 20-7z" />
  </svg>
);

const Spinner = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" opacity="0.25" />
    <path
      d="M21 12a9 9 0 0 0-9-9"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

function fileTypeLabel(name: string): string {
  const lower = name.toLowerCase();
  const ext = lower.includes('.') ? lower.split('.').pop() || '' : '';
  if (!ext) return 'FILE';
  if (ext.length > 6) return 'FILE';
  return ext.toUpperCase();
}

const Composer: React.FC<ComposerProps> = ({ onSend, onUpload, disabled, documents, isUploading, isIndexing }) => {
  const [input, setInput] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const selectedDocs = documents.filter((d) => !!d.selected);
  const hasDocs = selectedDocs.length > 0;


  const statusText = useMemo(() => {
    if (isUploading) return 'Uploading documents…';
    if (isIndexing) return 'Indexing documents…';
    return '';
  }, [isUploading, isIndexing]);

  const resizeTextarea = () => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = '0px';
    const next = Math.min(el.scrollHeight, 180);
    el.style.height = `${next}px`;
  };

  useEffect(() => {
    resizeTextarea();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  const handleSend = () => {
    const text = input.trim();
    if (!text) return;
    onSend(text);
    setInput('');
    requestAnimationFrame(() => resizeTextarea());
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled) handleSend();
    }
  };

  const handleUploadClick = () => fileRef.current?.click();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      onUpload(files);
      e.target.value = '';
    }
  };

  return (
    <div className="border-t border-gray-200 bg-primary">
      <div className="max-w-3xl mx-auto px-4 py-4">
        {/* Attached documents row (like ChatGPT) */}
        {hasDocs && (
          <div className="mb-3 flex flex-wrap gap-2">
            {selectedDocs.map((d) => (
              <div
                key={d.id}
                className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800"
                title={d.name}
              >
                <span className="font-semibold text-gray-600">{fileTypeLabel(d.name)}</span>
                <span className="max-w-[220px] truncate">{d.name}</span>

                {d.status === 'pending' && <Spinner className="w-4 h-4 animate-spin text-gray-500" />}
                {d.status === 'indexed' && <span className="text-green-700">●</span>}
                {d.status === 'failed' && <span className="text-red-700">●</span>}
              </div>
            ))}
          </div>
        )}

        {/* Upload/Indexing status */}
        {(isUploading || isIndexing) && (
          <div className="mb-2 flex items-center gap-2 text-xs text-gray-600">
            <Spinner className="w-4 h-4 animate-spin text-gray-600" />
            <span>{statusText}</span>
          </div>
        )}

        {/* Composer box */}
        <div className="flex items-end gap-2 rounded-2xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
          <input ref={fileRef} type="file" multiple className="hidden" onChange={handleFileChange} />

          <button
            type="button"
            onClick={handleUploadClick}
            disabled={disabled}
            className="h-9 w-9 inline-flex items-center justify-center rounded-xl hover:bg-gray-100 disabled:opacity-50"
            title="Upload documents"
          >
            <PaperclipIcon className="w-5 h-5 text-gray-700" />
          </button>

          <textarea
            ref={taRef}
            className="flex-1 resize-none overflow-hidden bg-transparent px-2 py-2 text-sm leading-relaxed focus:outline-none disabled:opacity-50"
            placeholder="Message…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            rows={1}
          />

          <button
            type="button"
            onClick={handleSend}
            disabled={disabled || input.trim().length === 0}
            className="h-9 w-9 inline-flex items-center justify-center rounded-xl bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-50"
            title="Send"
          >
            <SendIcon className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default Composer;
