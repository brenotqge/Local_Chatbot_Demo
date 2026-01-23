import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Document } from '../types';
import {
  getOrCreateUserId,
  loadDocGroups,
  saveDocGroups,
  DocGroup,
  generateId,
} from '../lib/storage';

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

  // Phase 6: Search + local groups (persisted per local user id)
  const userId = getOrCreateUserId();
  const [search, setSearch] = useState('');
  const [groups, setGroups] = useState<DocGroup[]>(() => loadDocGroups(userId));
  const [newGroupName, setNewGroupName] = useState('');

  useEffect(() => {
    saveDocGroups(userId, groups);
  }, [userId, groups]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((d) => d.name.toLowerCase().includes(q));
  }, [documents, search]);

  const groupedDocIds = useMemo(() => {
    const s = new Set<string>();
    for (const g of groups) for (const id of g.docIds) s.add(id);
    return s;
  }, [groups]);

  const ungroupedDocs = useMemo(() => {
    return filteredDocs.filter((d) => !groupedDocIds.has(d.id));
  }, [filteredDocs, groupedDocIds]);

  const createGroup = () => {
    const name = newGroupName.trim();
    if (!name) return;

    setGroups((prev) => [
      ...prev,
      {
        id: typeof crypto !== 'undefined' && (crypto as any).randomUUID ? (crypto as any).randomUUID() : generateId(),
        name,
        docIds: [],
        collapsed: false,
      },
    ]);
    setNewGroupName('');
  };

  const toggleGroupCollapsed = (groupId: string) => {
    setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, collapsed: !g.collapsed } : g)));
  };

  const addDocToGroup = (groupId: string, docId: string) => {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        if (g.docIds.includes(docId)) return g;
        return { ...g, docIds: [...g.docIds, docId] };
      }),
    );
  };

  const removeDocFromGroup = (groupId: string, docId: string) => {
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, docIds: g.docIds.filter((x) => x !== docId) } : g)),
    );
  };

  const setGroupSelected = (groupId: string, selected: boolean) => {
    const g = groups.find((x) => x.id === groupId);
    if (!g) return;
    for (const docId of g.docIds) {
      onToggleSelected(docId, selected);
    }
  };

  const deleteGroup = (groupId: string) => {
    setGroups((prev) => prev.filter((g) => g.id !== groupId));
  };

  return (
    <div className={`fixed inset-0 z-40 ${open ? 'block' : 'hidden'}`} aria-hidden={!open}>
      {/* Overlay */}
      <div className="absolute inset-0 bg-black opacity-25" onClick={onClose}></div>

      {/* Drawer panel */}
      <div
        className={`absolute top-0 right-0 h-full w-80 bg-primary shadow-lg transform transition-transform duration-200 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold">Documents</h2>
          <button onClick={onClose} className="text-xl">
            ×
          </button>
        </div>

        {/* Search + group creation */}
        <div className="p-4 space-y-3 border-b border-gray-200">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search documents…"
            className="w-full px-3 py-2 text-sm border rounded-lg"
            disabled={disabled}
          />

          <div className="flex gap-2">
            <input
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="New group name…"
              className="flex-1 px-3 py-2 text-sm border rounded-lg"
              disabled={disabled}
            />
            <button
              onClick={createGroup}
              className="px-3 py-2 text-sm bg-gray-900 text-white rounded-lg disabled:opacity-50"
              disabled={disabled || !newGroupName.trim()}
            >
              Create
            </button>
          </div>
        </div>

        {/* List area */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {documents.length === 0 ? (
            <p className="text-sm text-gray-500">No documents uploaded.</p>
          ) : (
            <>
              {/* Groups */}
              {groups.length > 0 && (
                <div className="space-y-3">
                  {groups.map((g) => {
                    // Only show docs in this group that also match the current search filter
                    const docsInGroup = filteredDocs.filter((d) => g.docIds.includes(d.id));
                    const allSelected = docsInGroup.length > 0 && docsInGroup.every((d) => !!d.selected);

                    return (
                      <div key={g.id} className="border border-gray-200 rounded-xl bg-white">
                        <div className="flex items-center gap-2 p-3">
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={(e) => setGroupSelected(g.id, e.target.checked)}
                            disabled={disabled || docsInGroup.length === 0}
                            title="Use this group as context"
                            className="h-4 w-4"
                          />

                          <button
                            onClick={() => toggleGroupCollapsed(g.id)}
                            className="text-sm font-medium flex-1 text-left"
                            disabled={disabled}
                            title={g.collapsed ? 'Expand' : 'Collapse'}
                          >
                            {g.collapsed ? '▶ ' : '▼ '}
                            {g.name} ({docsInGroup.length})
                          </button>

                          <button
                            onClick={() => deleteGroup(g.id)}
                            className="text-xs px-2 py-1 border rounded disabled:opacity-50"
                            disabled={disabled}
                            title="Delete group (does not delete documents)"
                          >
                            Delete
                          </button>
                        </div>

                        {!g.collapsed && (
                          <ul className="px-3 pb-3 space-y-2">
                            {docsInGroup.length === 0 ? (
                              <li className="text-xs text-gray-500 p-2">No matching documents in this group.</li>
                            ) : (
                              docsInGroup.map((doc) => (
                                <li
                                  key={doc.id}
                                  className="flex items-center gap-2 border border-gray-100 rounded-lg p-2"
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
                                    <div className="text-sm font-medium truncate">{doc.name}</div>
                                    <div className="text-xs text-gray-500">{doc.status}</div>
                                  </div>

                                  <button
                                    onClick={() => removeDocFromGroup(g.id, doc.id)}
                                    className="text-xs px-2 py-1 border rounded disabled:opacity-50"
                                    disabled={disabled}
                                    title="Remove from group"
                                  >
                                    Remove
                                  </button>

                                  <button
                                    onClick={() => onDelete(doc.id)}
                                    className="text-red-600 hover:text-red-800 ml-1 disabled:opacity-50"
                                    disabled={disabled}
                                    title="Delete document"
                                  >
                                    🗑️
                                  </button>
                                </li>
                              ))
                            )}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Ungrouped docs */}
              {ungroupedDocs.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs text-gray-600">Ungrouped</div>
                  <ul className="space-y-3">
                    {ungroupedDocs.map((doc) => (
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

                        {groups.length > 0 && (
                          <select
                            className="text-xs border rounded px-2 py-1 disabled:opacity-50"
                            defaultValue=""
                            disabled={disabled}
                            onChange={(e) => {
                              const gid = e.target.value;
                              if (gid) addDocToGroup(gid, doc.id);
                              e.currentTarget.value = '';
                            }}
                            title="Add to group"
                          >
                            <option value="" disabled>
                              Add…
                            </option>
                            {groups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                        )}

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
                </div>
              )}

              {/* If search filters everything out */}
              {filteredDocs.length === 0 && (
                <p className="text-sm text-gray-500">No documents match your search.</p>
              )}
            </>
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