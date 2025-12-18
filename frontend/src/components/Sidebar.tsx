import React, { useState } from 'react';
import { Conversation } from '../types';

interface SidebarProps {
  /**
   * List of conversations to display. Each conversation contains
   * metadata such as the title and updated timestamp.
   */
  conversations: Conversation[];
  /**
   * ID of the currently selected conversation. Used to highlight the
   * active item.
   */
  selectedId: string | null;
  /**
   * Called when a conversation is selected from the list.
   */
  onSelect: (id: string) => void;
  /**
   * Called when the user requests a new conversation.
   */
  onCreate: () => void;
  /**
   * Called when a conversation is deleted. The id of the conversation
   * to delete is passed as an argument.
   */
  onDelete: (id: string) => void;
  /**
   * Called when a conversation is renamed. Receives the id and the
   * new title. Implementations should update storage accordingly.
   */
  onRename: (id: string, newTitle: string) => void;
  /**
   * Current search filter string. Conversations are filtered by title.
   */
  filter: string;
  /**
   * Invoked whenever the search input changes. The new value is
   * passed to this callback.
   */
  onFilterChange: (value: string) => void;
}

/**
 * Sidebar component showing the list of conversations and controls to
 * create, filter and manage them. It uses a simple local editing state
 * to allow renaming individual conversations. The sidebar does not
 * manage any global state itself; all changes are propagated via
 * callback props to the parent component.
 */
const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  selectedId,
  onSelect,
  onCreate,
  onDelete,
  onRename,
  filter,
  onFilterChange,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>('');

  const handleRenameStart = (id: string, title: string) => {
    setEditingId(id);
    setEditValue(title);
  };

  const handleRenameCommit = () => {
    if (editingId) {
      const trimmed = editValue.trim();
      if (trimmed) {
        onRename(editingId, trimmed);
      }
    }
    setEditingId(null);
    setEditValue('');
  };

  return (
    <div className="flex flex-col w-64 bg-primary border-r border-gray-200 h-screen overflow-y-auto">
      <div className="p-4 border-b border-gray-200 flex items-center justify-between">
        <span className="font-semibold text-lg">Chatbot</span>
        <button
          onClick={onCreate}
          className="ml-2 rounded-full bg-gray-300 hover:bg-gray-400 text-gray-800 w-8 h-8 flex items-center justify-center"
          title="New conversation"
        >
          +
        </button>
      </div>
      <div className="p-4">
        <input
          type="text"
          value={filter}
          onChange={(e) => onFilterChange(e.target.value)}
          placeholder="Search conversations…"
          className="w-full px-3 py-2 border border-gray-300 rounded text-sm"
        />
      </div>
      <nav className="flex-1 overflow-y-auto">
        {conversations.length === 0 && (
          <p className="px-4 text-sm text-gray-500">No conversations yet.</p>
        )}
        {conversations
          .filter((c) =>
            c.title.toLowerCase().includes(filter.toLowerCase()),
          )
          .map((c) => {
            const isSelected = c.id === selectedId;
            return (
              <div
                key={c.id}
                className={`px-4 py-2 flex items-center justify-between cursor-pointer ${
                  isSelected ? 'bg-gray-200' : 'hover:bg-gray-100'
                }`}
                onClick={() => onSelect(c.id)}
              >
                {editingId === c.id ? (
                  <input
                    className="flex-1 bg-white border border-gray-300 rounded px-2 py-1 text-sm"
                    value={editValue}
                    autoFocus
                    onChange={(e) => setEditValue(e.target.value)}
                    onBlur={handleRenameCommit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleRenameCommit();
                      } else if (e.key === 'Escape') {
                        setEditingId(null);
                        setEditValue('');
                      }
                    }}
                  />
                ) : (
                  <div className="flex-1 overflow-hidden">
                    <div className="font-medium text-sm truncate">
                      {c.title || 'Untitled'}
                    </div>
                    <div className="text-xs text-gray-500 truncate">
                      {new Date(c.updatedAt).toLocaleString()}
                    </div>
                  </div>
                )}
                <div className="flex items-center space-x-2 ml-2">
                  {editingId !== c.id && (
                    <button
                      className="text-gray-500 hover:text-gray-700 p-1"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRenameStart(c.id, c.title);
                      }}
                      title="Rename"
                    >
                      ✏️
                    </button>
                  )}
                  <button
                    className="text-gray-500 hover:text-red-600 p-1"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(c.id);
                    }}
                    title="Delete"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            );
          })}
      </nav>
    </div>
  );
};

export default Sidebar;