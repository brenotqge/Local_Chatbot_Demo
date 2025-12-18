import React, { useRef, useState } from 'react';

interface ComposerProps {
  /**
   * Called when the user sends a message. The message text is passed
   * as an argument. The component manages clearing its own input.
   */
  onSend: (message: string) => void;
  /**
   * Called when one or more files are selected via the upload button.
   * Files are passed through directly to the parent for uploading.
   */
  onUpload: (files: FileList) => void;
  /**
   * Disables the input and send button, e.g. while the assistant is
   * streaming a response or the backend is offline.
   */
  disabled: boolean;
}

const Composer: React.FC<ComposerProps> = ({ onSend, onUpload, disabled }) => {
  const [input, setInput] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSend = () => {
    const text = input.trim();
    if (!text) return;
    onSend(text);
    setInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled) handleSend();
    }
  };

  const handleUploadClick = () => {
    fileRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      onUpload(files);
      // reset file input so same file can be selected again
      e.target.value = '';
    }
  };

  return (
    <div className="border-t border-gray-200 p-4 bg-primary">
      <div className="flex items-center space-x-2">
        {/* Upload */}
        <input
          ref={fileRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleFileChange}
        />
        <button
          type="button"
          onClick={handleUploadClick}
          disabled={disabled}
          className="rounded px-3 py-2 text-sm bg-gray-100 hover:bg-gray-200 border border-gray-300 disabled:opacity-50"
          title="Upload documents for this chat"
        >
          Upload
        </button>

        {/* Textarea */}
        <textarea
          className="flex-1 min-h-[40px] max-h-32 px-3 py-2 border border-gray-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-50"
          placeholder="Type your message…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
        />

        {/* Send */}
        <button
          type="button"
          onClick={handleSend}
          disabled={disabled || input.trim().length === 0}
          className="rounded px-3 py-2 text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Send
        </button>
      </div>
      <div className="mt-2 text-xs text-gray-500">
        Tip: Press Enter to send, Shift+Enter for a new line. RAG is decided automatically by the backend based on indexed documents.
      </div>
    </div>
  );
};

export default Composer;
