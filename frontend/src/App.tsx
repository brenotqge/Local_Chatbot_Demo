import React, { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar';
import ChatHeader from './components/ChatHeader';
import ChatWindow from './components/ChatWindow';
import Composer from './components/Composer';
import DocumentsDrawer from './components/DocumentsDrawer';
import { useToast } from './components/ToastProvider';
import {
  uploadDocuments,
  getDocuments,
  deleteDocument,
  reindexDocuments,
  chat,
  chatStream,
  checkBackend,
} from './lib/api';
import { loadConversations, saveConversations, generateId } from './lib/storage';
import { Conversation, Message, Source } from './types';

function createNewConversation(title = 'New Chat'): Conversation {
  const now = new Date().toISOString();
  return {
    id: generateId(),
    title,
    messages: [],
    documents: [],
    createdAt: now,
    updatedAt: now,
  };
}

const App: React.FC = () => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean>(true);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [showDrawer, setShowDrawer] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [filter, setFilter] = useState<string>('');
  const { addToast } = useToast();

  useEffect(() => {
    const loaded = loadConversations();
    if (loaded.length > 0) {
      setConversations(loaded);
      setSelectedId(loaded[0].id);
    } else {
      const initial = createNewConversation();
      setConversations([initial]);
      setSelectedId(initial.id);
    }
  }, []);

  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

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

  const currentConversation = conversations.find((c) => c.id === selectedId);

  const cloneConversation = (c: Conversation): Conversation => ({
  ...c,
  messages: c.messages.map((m) => ({
    ...m,
    sources: m.sources ? [...m.sources] : undefined,
  })),
  documents: c.documents.map((d) => ({ ...d })),
  });

  const updateConversation = (id: string, updater: (c: Conversation) => Conversation) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? updater(cloneConversation(c)) : c)),
    );
  };

  const handleCreate = () => {
    const conv = createNewConversation();
    setConversations((prev) => [conv, ...prev]);
    setSelectedId(conv.id);
  };

  const handleSelect = (id: string) => setSelectedId(id);

  const handleDelete = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (selectedId === id) {
      setTimeout(() => {
        setConversations((list) => {
          if (list.length > 0) {
            setSelectedId(list[0].id);
            return list;
          }
          const conv = createNewConversation();
          setSelectedId(conv.id);
          return [conv];
        });
      }, 0);
    }
  };

  const handleRename = (id: string, newTitle: string) => {
    updateConversation(id, (c) => {
      c.title = newTitle;
      c.updatedAt = new Date().toISOString();
      return c;
    });
  };

  const handleToggleSelectedDoc = (docId: string, selected: boolean) => {
    if (!currentConversation) return;
    const convId = currentConversation.id;

    updateConversation(convId, (c) => {
      c.documents = c.documents.map((d) => (d.id === docId ? { ...d, selected } : d));
      c.updatedAt = new Date().toISOString();
      return c;
    });
  };

  const appendMessage = (id: string, message: Message) => {
    updateConversation(id, (c) => {
      c.messages.push(message);
      c.updatedAt = new Date().toISOString();
      return c;
    });
  };

  const updateAssistantMessage = (convId: string, msgId: string, content: string, sources?: Source[]) => {
    updateConversation(convId, (c) => {
      const idx = c.messages.findIndex((m) => m.id === msgId);
      if (idx >= 0) {
        c.messages[idx] = { ...c.messages[idx], content, sources } as Message;
        c.updatedAt = new Date().toISOString();
      }
      return c;
    });
  };

  const removeMessage = (convId: string, msgId: string) => {
    updateConversation(convId, (c) => {
      c.messages = c.messages.filter((m) => m.id !== msgId);
      c.updatedAt = new Date().toISOString();
      return c;
    });
  };

  const handleSend = async (messageText: string) => {
    if (!currentConversation || !selectedId) return;

    const convId = currentConversation.id;

    const docGroups = (currentConversation.documents ?? [])
      .filter((d) => !!d.selected)
      .map((d) => d.id);

    const userMsg: Message = {
      id: generateId(),
      role: 'user',
      content: messageText,
      createdAt: new Date().toISOString(),
    };
    appendMessage(convId, userMsg);

    const assistantId = generateId();
    const assistantMsg: Message = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
    };
    appendMessage(convId, assistantMsg);

    setIsStreaming(true);

    try {
      const generator = chatStream(convId, messageText, docGroups);

      let done = false;
      let collected = '';
      let sources: Source[] = [];

      while (!done) {
        const { value, done: streamDone } = await generator.next();
        done = streamDone;

        if (!done && typeof value === 'string') {
          const chunk = value;

          // Spacing safety: if backend (or parser) sends tokens without spaces,
          // insert a space when appropriate.
          const needsSpace =
            collected.length > 0 &&
            !/\s$/.test(collected) &&
            chunk.length > 0 &&
            !/^\s/.test(chunk);

          collected += (needsSpace ? ' ' : '') + chunk;
          updateAssistantMessage(convId, assistantId, collected);
        } else if (done) {
          const final = value as any;
          if (final && final.sources) sources = final.sources;
        }
      }

      updateAssistantMessage(convId, assistantId, collected, sources);
    } catch (err) {
      try {
        const resp = await chat(convId, messageText, docGroups);
        updateAssistantMessage(convId, assistantId, resp.answer, resp.sources);
      } catch (err2) {
        removeMessage(convId, assistantId);
        const sysMsg: Message = {
          id: generateId(),
          role: 'system',
          content: `Error: ${String(err2 || err)}`,
          createdAt: new Date().toISOString(),
        };
        appendMessage(convId, sysMsg);
        addToast('Failed to send message');
      }
    } finally {
      setIsStreaming(false);
    }
  };


  const mergeDocsPreservingSelection = (prevDocs: any[], freshDocs: any[]) => {
    const selectedMap = new Map<string, boolean>();
    for (const d of prevDocs || []) selectedMap.set(d.id, !!d.selected);

    return (freshDocs || []).map((d) => ({
      ...d,
      // keep previous selection if present; default to selected if new
      selected: selectedMap.has(d.id) ? selectedMap.get(d.id) : true,
    }));
  };



  const handleUpload = async (files: FileList) => {
    if (!currentConversation) return;
    const convId = currentConversation.id;

    setIsUploading(true);
    try {
      const resp = await uploadDocuments(convId, Array.from(files));
      const indexed = typeof resp?.docs_indexed === 'number' ? resp.docs_indexed : null;
      addToast(indexed !== null ? `Files uploaded (indexed ${indexed} chunks)` : 'Files uploaded');

      const docs = await getDocuments(convId);
      updateConversation(convId, (c) => {
        c.documents = mergeDocsPreservingSelection(c.documents, docs);
        return c;
      });
    } catch (err) {
      addToast(`Document upload failed: ${String(err)}`);
    } finally {
      setIsUploading(false);
    }
  };


  const handleDeleteDocument = async (docId: string) => {
    if (!currentConversation) return;
    const convId = currentConversation.id;

    try {
      await deleteDocument(docId);
      addToast('Document deleted');

      const docs = await getDocuments(convId);
      updateConversation(convId, (c) => {
        c.documents = mergeDocsPreservingSelection(c.documents, docs);
        return c;
      });
    } catch (err) {
      addToast('Failed to delete document');
    }
  };

  const handleReindex = async () => {
    if (!currentConversation) return;
    const convId = currentConversation.id;

    try {
      await reindexDocuments(convId);
      addToast('Reindexing triggered');

      updateConversation(convId, (c) => {
        c.documents = c.documents.map((d) => ({ ...d, status: 'pending' }));
        return c;
      });

      setTimeout(async () => {
        const docs = await getDocuments(convId);
        updateConversation(convId, (c) => {
          c.documents = mergeDocsPreservingSelection(c.documents, docs);
          return c;
        });
      }, 2000);
    } catch (err) {
      addToast('Failed to reindex documents');
    }
  };

  const openDrawer = () => setShowDrawer(true);
  const closeDrawer = () => setShowDrawer(false);

  useEffect(() => {
    if (showDrawer && currentConversation) {
      const convId = currentConversation.id;
      getDocuments(convId).then((docs) => {
        updateConversation(convId, (c) => {
          c.documents = mergeDocsPreservingSelection(c.documents, docs);
          return c;
        });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDrawer]);

  const docs = currentConversation?.documents ?? [];
  const isIndexing = docs.some((d) => d.status === 'pending');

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
      />
      <div className="flex flex-col flex-1">
        <ChatHeader
          conversation={currentConversation}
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

export default App;
