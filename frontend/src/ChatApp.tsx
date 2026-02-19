import React, { useEffect, useMemo, useState } from "react";
import Sidebar from "./components/Sidebar";
import ChatHeader from "./components/ChatHeader";
import ChatWindow from "./components/ChatWindow";
import Composer from "./components/Composer";
import DocumentsDrawer from "./components/DocumentsDrawer";
import { useToast } from "./components/ToastProvider";

import {
  uploadDocuments,
  getDocuments,
  deleteDocument,
  reindexDocuments,
  chat,
  chatStream,
  checkBackend,
  getSessions,
  getSessionMessages,
  renameSession,
  deleteSession as deleteSessionApi,
} from "./lib/api";

import { generateId } from "./lib/storage";
import { Conversation, Message, Source, Document, Role } from "./types";

type MeUser = { id: string; email: string; display_name?: string | null };

// Local-only conversation marker (not yet persisted server-side)
type LocalConversation = Conversation & { isLocal?: boolean };

function createNewConversation(title = "New Chat"): LocalConversation {
  const now = new Date().toISOString();
  return {
    id: generateId(),
    title,
    messages: [],
    documents: [],
    createdAt: now,
    updatedAt: now,
    isLocal: true,
  };
}

function mapSessionToConversation(s: {
  session_id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
}): LocalConversation {
  return {
    id: s.session_id,
    title: s.title ?? "New Chat",
    messages: [],
    documents: [],
    createdAt: s.created_at,
    updatedAt: s.updated_at,
    isLocal: false,
  };
}

type Props = {
  authUser: MeUser;
  onLogout: () => void;
};

const ChatApp: React.FC<Props> = ({ authUser, onLogout }) => {
  const { addToast } = useToast();

  const [conversations, setConversations] = useState<LocalConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean>(true);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [showDrawer, setShowDrawer] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [filter, setFilter] = useState<string>("");

  const currentConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId]
  );

  const cloneConversation = (c: LocalConversation): LocalConversation => ({
    ...c,
    messages: c.messages.map((m) => ({
      ...m,
      sources: m.sources ? [...m.sources] : undefined,
    })),
    documents: (c.documents ?? []).map((d) => ({ ...d })),
    isLocal: c.isLocal,
  });

  const updateConversation = (id: string, updater: (c: LocalConversation) => LocalConversation) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? updater(cloneConversation(c)) : c)));
  };

  // ===== Backend health =====
  useEffect(() => {
    let active = true;
    const poll = async () => {
      const ok = await checkBackend();
      if (active) setBackendOnline(ok);
    };
    poll();
    const id = setInterval(poll, 10000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  // ===== Boot: load sessions from backend =====
  useEffect(() => {
    let alive = true;

    const boot = async () => {
      try {
        const sessions = await getSessions();
        if (!alive) return;

        const mapped = sessions.map(mapSessionToConversation);

        if (mapped.length > 0) {
          setConversations(mapped);
          setSelectedId(mapped[0].id);
        } else {
          const initial = createNewConversation();
          setConversations([initial]);
          setSelectedId(initial.id);
        }
      } catch (e) {
        addToast(`Failed to load sessions: ${String(e)}`);
        const initial = createNewConversation();
        setConversations([initial]);
        setSelectedId(initial.id);
      }
    };

    boot();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ===== Sessions refresh (used after first message, rename, delete) =====
  const refreshSessions = async () => {
    try {
      const sessions = await getSessions();

      setConversations((prev) => {
        const prevMap = new Map(prev.map((c) => [c.id, c]));

        const serverConvs: LocalConversation[] = sessions.map((s) => {
          const existing = prevMap.get(s.session_id);
          if (existing) {
            return {
              ...existing,
              id: s.session_id,
              title: s.title ?? existing.title ?? "New Chat",
              createdAt: s.created_at,
              updatedAt: s.updated_at,
              isLocal: false,
            };
          }
          return mapSessionToConversation(s);
        });

        const locals = prev.filter((c) => c.isLocal);
        return [...locals, ...serverConvs];
      });
    } catch {
      // ignore
    }
  };

  // ===== Conversations (create/select/delete/rename) =====
  const handleCreate = () => {
    const conv = createNewConversation();
    setConversations((prev) => [conv, ...prev]);
    setSelectedId(conv.id);
  };

  const loadMessagesForSession = async (sessionId: string) => {
    const msgs = await getSessionMessages(sessionId);

    const mapped: Message[] = msgs.map((m) => ({
      id: String(m.id),
      role: m.role as Role,
      content: m.content,
      createdAt: m.created_at,
    }));

    updateConversation(sessionId, (c) => ({ ...c, messages: mapped }));
  };

  const handleSelect = async (id: string) => {
    setSelectedId(id);

    const conv = conversations.find((c) => c.id === id);
    if (!conv) return;
    if (conv.isLocal) return;

    try {
      await loadMessagesForSession(id);
    } catch (e) {
      addToast(`Failed to load messages: ${String(e)}`);
    }
  };

  const handleDelete = async (id: string) => {
    const conv = conversations.find((c) => c.id === id);

    setConversations((prev) => prev.filter((c) => c.id !== id));

    if (conv && !conv.isLocal) {
      try {
        await deleteSessionApi(id);
      } catch (e) {
        addToast(`Failed to delete session: ${String(e)}`);
      }
    }

    if (selectedId === id) {
      setTimeout(() => {
        setConversations((list) => {
          if (list.length > 0) {
            setSelectedId(list[0].id);
            return list;
          }
          const fresh = createNewConversation();
          setSelectedId(fresh.id);
          return [fresh];
        });
      }, 0);
    }
  };

  const handleRename = async (id: string, newTitle: string) => {
    updateConversation(id, (c) => ({
      ...c,
      title: newTitle,
      updatedAt: new Date().toISOString(),
    }));

    const conv = conversations.find((c) => c.id === id);
    if (!conv || conv.isLocal) return;

    try {
      await renameSession(id, newTitle);
      await refreshSessions();
    } catch (e) {
      addToast(`Failed to rename session: ${String(e)}`);
    }
  };

  // ===== Docs selection (per-conversation) =====
  const handleToggleSelectedDoc = (docId: string, selected: boolean) => {
    if (!currentConversation) return;
    const convId = currentConversation.id;

    updateConversation(convId, (c) => ({
      ...c,
      documents: (c.documents ?? []).map((d) => (d.id === docId ? { ...d, selected } : d)),
      updatedAt: new Date().toISOString(),
    }));
  };

  // ===== Messages helpers =====
  const appendMessage = (id: string, message: Message) => {
    updateConversation(id, (c) => ({
      ...c,
      messages: [...c.messages, message],
      updatedAt: new Date().toISOString(),
    }));
  };

  const updateAssistantMessage = (convId: string, msgId: string, content: string, sources?: Source[]) => {
    updateConversation(convId, (c) => {
      const idx = c.messages.findIndex((m) => m.id === msgId);
      if (idx < 0) return c;

      const next = [...c.messages];
      next[idx] = { ...next[idx], content, sources };

      return { ...c, messages: next, updatedAt: new Date().toISOString() };
    });
  };

  const removeMessage = (convId: string, msgId: string) => {
    updateConversation(convId, (c) => ({
      ...c,
      messages: c.messages.filter((m) => m.id !== msgId),
      updatedAt: new Date().toISOString(),
    }));
  };

  // ===== Docs merge =====
  const mergeDocsPreservingSelection = (prevDocs: Document[], freshDocs: Document[]): Document[] => {
    const selectedMap = new Map<string, boolean>();
    for (const d of prevDocs || []) selectedMap.set(d.id, !!d.selected);

    return (freshDocs || []).map((d) => ({
      ...d,
      selected: selectedMap.has(d.id) ? selectedMap.get(d.id) : true,
    }));
  };

  // ===== Upload docs =====
  const handleUpload = async (files: FileList) => {
    if (!currentConversation) return;
    const convId = currentConversation.id;

    setIsUploading(true);
    try {
      const resp = await uploadDocuments(convId, Array.from(files));
      const indexed = typeof (resp as any)?.docs_indexed === "number" ? (resp as any).docs_indexed : null;
      addToast(indexed !== null ? `Files uploaded (indexed ${indexed} chunks)` : "Files uploaded");

      const docs = await getDocuments(convId, "user");
      updateConversation(convId, (c) => ({ ...c, documents: mergeDocsPreservingSelection(c.documents, docs) }));
    } catch (err) {
      addToast(`Document upload failed: ${String(err)}`);
    } finally {
      setIsUploading(false);
    }
  };

  // ===== Delete doc =====
  const handleDeleteDocument = async (docId: string) => {
    if (!currentConversation) return;
    const convId = currentConversation.id;

    updateConversation(convId, (c) => ({
      ...c,
      documents: (c.documents ?? []).filter((d) => d.id !== docId),
    }));

    try {
      await deleteDocument(docId);
      addToast("Document deleted");

      const docs = await getDocuments(convId, "user");
      updateConversation(convId, (c) => ({ ...c, documents: mergeDocsPreservingSelection(c.documents, docs) }));
    } catch {
      addToast("Failed to delete document");
      try {
        const docs = await getDocuments(convId, "user");
        updateConversation(convId, (c) => ({ ...c, documents: mergeDocsPreservingSelection(c.documents, docs) }));
      } catch {
        // ignore
      }
    }
  };

  // ===== Reindex =====
  const handleReindex = async () => {
    if (!currentConversation) return;
    const convId = currentConversation.id;

    try {
      await reindexDocuments(convId);
      addToast("Reindexing triggered");

      updateConversation(convId, (c) => ({
        ...c,
        documents: (c.documents ?? []).map((d) => ({ ...d, status: "pending" })),
      }));

      setTimeout(async () => {
        const docs = await getDocuments(convId, "user");
        updateConversation(convId, (c) => ({ ...c, documents: mergeDocsPreservingSelection(c.documents, docs) }));
      }, 2000);
    } catch {
      addToast("Failed to reindex documents");
    }
  };

  // ===== Chat send =====
  const handleSend = async (messageText: string) => {
    if (!currentConversation || !selectedId) return;
    const convId = currentConversation.id;

    const docGroups = (currentConversation.documents ?? [])
      .filter((d) => !!d.selected)
      .map((d) => d.id);

    const userMsg: Message = {
      id: generateId(),
      role: "user",
      content: messageText,
      createdAt: new Date().toISOString(),
    };
    appendMessage(convId, userMsg);

    const assistantId = generateId();
    const assistantMsg: Message = {
      id: assistantId,
      role: "assistant",
      content: "",
      createdAt: new Date().toISOString(),
    };
    appendMessage(convId, assistantMsg);

    setIsStreaming(true);

    try {
      const generator = chatStream(convId, messageText, docGroups);

      let done = false;
      let collected = "";
      let sources: Source[] = [];

      while (!done) {
        const { value, done: streamDone } = await generator.next();
        done = streamDone;

        if (!done && typeof value === "string") {
          const chunk = value;
          const needsSpace =
            collected.length > 0 && !/\s$/.test(collected) && chunk.length > 0 && !/^\s/.test(chunk);

          collected += (needsSpace ? " " : "") + chunk;
          updateAssistantMessage(convId, assistantId, collected);
        } else if (done) {
          const final = value as any;
          if (final && final.sources) sources = final.sources as Source[];
        }
      }

      updateAssistantMessage(convId, assistantId, collected, sources);

      // Session now exists server-side → mark persisted and refresh sidebar
      updateConversation(convId, (c) => ({ ...c, isLocal: false }));
      await refreshSessions();
    } catch (err) {
      try {
        const resp = await chat(convId, messageText, docGroups);
        updateAssistantMessage(convId, assistantId, resp.answer, resp.sources);

        updateConversation(convId, (c) => ({ ...c, isLocal: false }));
        await refreshSessions();
      } catch (err2) {
        removeMessage(convId, assistantId);
        const sysMsg: Message = {
          id: generateId(),
          role: "system",
          content: `Error: ${String(err2 || err)}`,
          createdAt: new Date().toISOString(),
        };
        appendMessage(convId, sysMsg);
        addToast("Failed to send message");
      }
    } finally {
      setIsStreaming(false);
    }
  };

  const openDrawer = () => setShowDrawer(true);
  const closeDrawer = () => setShowDrawer(false);

  // Load docs when opening drawer (keeps your existing behavior)
  useEffect(() => {
    if (showDrawer && currentConversation) {
      const convId = currentConversation.id;
      getDocuments(convId, "user")
        .then((docs) => {
          updateConversation(convId, (c) => ({ ...c, documents: mergeDocsPreservingSelection(c.documents, docs) }));
        })
        .catch(() => {
          // ignore
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDrawer]);

  const docs = currentConversation?.documents ?? [];
  const isIndexing = docs.some((d) => d.status === "pending");

  return (
    <div className="flex h-screen">
      <Sidebar
        conversations={conversations}
        selectedId={selectedId}
        onSelect={handleSelect}
        onCreate={handleCreate}
        onDelete={handleDelete}
        onRename={handleRename}
        filter={filter}
        onFilterChange={setFilter}
        user={authUser}
        onLogout={onLogout}
      />

      <div className="flex flex-col flex-1">
        <ChatHeader
          conversation={currentConversation ?? undefined}
          backendOnline={backendOnline}
          onOpenDocuments={openDrawer}
        />

        <ChatWindow messages={currentConversation?.messages || []} isStreaming={isStreaming} />

        <Composer
          onSend={handleSend}
          onUpload={handleUpload}
          disabled={!backendOnline || isStreaming}
          documents={docs}
          isUploading={isUploading}
          isIndexing={!isUploading && isIndexing}
        />
      </div>

      {currentConversation && (
        <DocumentsDrawer
          open={showDrawer}
          documents={currentConversation.documents}
          onClose={closeDrawer}
          onUpload={handleUpload}
          onDelete={handleDeleteDocument}
          onReindex={handleReindex}
          onToggleSelected={handleToggleSelectedDoc}
          disabled={!backendOnline || isStreaming}
        />
      )}
    </div>
  );
};

export default ChatApp;
