import React, { useMemo, useState } from "react";
import { Conversation } from "../types";

type SidebarUser = {
  email: string;
  display_name?: string | null;
};

interface SidebarProps {
  conversations: Conversation[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onDelete: (id: string) => void;
  onRename: (id: string, newTitle: string) => void;
  filter: string;
  onFilterChange: (value: string) => void;

  // Phase 10 additions
  user: SidebarUser;
  onLogout: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  selectedId,
  onSelect,
  onCreate,
  onDelete,
  onRename,
  filter,
  onFilterChange,
  user,
  onLogout,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>("");

  const display = (user.display_name?.trim() || user.email || "").trim();

  const initials = useMemo(() => {
    const base = display || "U";
    const parts = base
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase())
      .join("");
    return parts || "U";
  }, [display]);

  const handleRenameStart = (id: string, title: string) => {
    setEditingId(id);
    setEditValue(title);
  };

  const handleRenameCommit = () => {
    if (editingId) {
      const trimmed = editValue.trim();
      if (trimmed) onRename(editingId, trimmed);
    }
    setEditingId(null);
    setEditValue("");
  };

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => (c.title || "").toLowerCase().includes(q));
  }, [conversations, filter]);

  return (
    <div className="flex flex-col w-64 bg-primary border-r border-gray-200 h-screen overflow-y-auto">
      {/* User panel */}
      <div className="p-4 pb-2">
        <div className="flex items-center justify-between p-3 rounded-xl border bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-semibold shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">{display || "User"}</div>
              <div className="text-xs text-gray-500 truncate">{user.email}</div>
            </div>
          </div>

          <button
            className="text-xs text-gray-700 hover:underline"
            onClick={onLogout}
            title="Logout"
          >
            Logout
          </button>
        </div>
      </div>

      {/* New chat */}
      <div className="px-4 pb-3">
        <button
          onClick={onCreate}
          className="w-full rounded-xl bg-gray-900 text-white py-2 text-sm font-medium hover:bg-gray-800"
          title="New chat"
        >
          New Chat
        </button>
      </div>

      {/* Search */}
      <div className="px-4 pb-3">
        <input
          type="text"
          value={filter}
          onChange={(e) => onFilterChange(e.target.value)}
          placeholder="Search conversations…"
          className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white"
        />
      </div>

      {/* Conversation list */}
      <nav className="flex-1 overflow-y-auto">
        {filtered.length === 0 && (
          <p className="px-4 text-sm text-gray-500">
            {conversations.length === 0 ? "No conversations yet." : "No matches."}
          </p>
        )}

        {filtered.map((c) => {
          const isSelected = c.id === selectedId;

          return (
            <div
              key={c.id}
              className={`px-4 py-2 flex items-center justify-between cursor-pointer ${
                isSelected ? "bg-gray-200" : "hover:bg-gray-100"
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
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleRenameCommit();
                    } else if (e.key === "Escape") {
                      setEditingId(null);
                      setEditValue("");
                    }
                  }}
                />
              ) : (
                <div className="flex-1 overflow-hidden">
                  <div className="font-medium text-sm truncate">{c.title || "Untitled"}</div>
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
