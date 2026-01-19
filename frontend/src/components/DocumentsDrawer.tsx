import React, { useRef } from 'react';
import { Document } from '../types';

interface DocumentsDrawerProps {
  open: boolean;
  documents: Document[];
  onClose: () => void;
  onUpload: (files: FileList) => void;
  onDelete: (docId: string) => void;
  onReindex: () => void;
  onToggleSelected: (docId: string, selected: boolean) => void;
  disabled: boolean;
}

/**
 * DocumentsDrawer shows the list of uploaded documents associated with
 * the current conversation. Users can upload new files, remove
 * existing ones and trigger reindexing of all documents. The drawer
 * slides in from the right when `open` is true.
 */
const DocumentsDrawer: React.FC<DocumentsDrawerProps> = ({
  open,
  documents,
  onClose,
  onUpload,
  onDelete,
  onReindex,
  onToggleSelected,
  disabled,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleUploadClick = () => {
    if (disabled) return;
    fileRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      onUpload(files);
      e.target.value = '';
    }
  };

  return (
    <div
      className={`fixed inset-0 z-40 ${open ? 'block' : 'hidden'}`}
      aria-hidden={!open}
    >
      {/* Overlay */}
      <div
        className="absolute inset-0 bg-black opacity-25"
        onClick={onClose}
      ></div>
      {/* Drawer panel */}
      <div
        className={`absolute top-0 right-0 h-full w-80 bg-primary shadow-lg transform transition-transform duration-200 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold">Documents</h2>
          <button onClick={onClose} className="text-xl">×</button>
        </div>
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {documents.length === 0 ? (
            <p className="text-sm text-gray-500">No documents uploaded.</p>
          ) : (
            <ul className="space-y-3">
              {documents.map((doc) => (
                <li
                  key={doc.id}
                  className="border border-gray-200 rounded-xl p-3 flex gap-3 items-center text-sm bg-white"
                >
                  <input
                    type="checkbox"
                    checked={!!doc.selected}
                    onChange={(e) => onToggleSelected(doc.id, e.target.checked)}
                    disabled={disabled}
                    className="h-4 w-4"
                    title="Use this document in this conversation"
                  />

                  <div className="flex-1 overflow-hidden">
                    <div className="font-medium truncate">{doc.name}</div>
                    <div className="text-xs text-gray-500">{doc.status}</div>
                  </div>

                  <button
                    onClick={() => onDelete(doc.id)}
                    className="text-red-600 hover:text-red-800 ml-2 disabled:opacity-50"
                    disabled={disabled}
                    title="Delete"
                  >
                    🗑️
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {/* Actions */}
        <div className="p-4 border-t border-gray-200 space-y-2">
          <input
            type="file"
            multiple
            ref={fileRef}
            className="hidden"
            onChange={handleFileChange}
            accept=".pdf,.txt,.md,.markdown,.doc,.docx"
          />
          <button
            onClick={handleUploadClick}
            className="w-full py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            disabled={disabled}
          >
            Upload Documents
          </button>
          <button
            onClick={onReindex}
            className="w-full py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
            disabled={disabled || documents.length === 0}
          >
            Reindex All
          </button>
        </div>
      </div>
    </div>
  );
};

export default DocumentsDrawer;