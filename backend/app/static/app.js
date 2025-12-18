
/* Static backend test UI: chat + documents */
function uid() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

const LS_KEY = "rag_session_id";

const sessionIdEl = document.getElementById("sessionId");
const healthDot = document.getElementById("healthDot");
const healthBtn = document.getElementById("healthBtn");
const newSessionBtn = document.getElementById("newSessionBtn");

const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("fileInput");
const refreshDocsBtn = document.getElementById("refreshDocsBtn");
const deleteAllDocsBtn = document.getElementById("deleteAllDocsBtn");
const docsList = document.getElementById("docsList");

const chatLog = document.getElementById("chatLog");
const msgInput = document.getElementById("messageInput");
const sendBtn = document.getElementById("sendBtn");
const clearChatBtn = document.getElementById("clearChatBtn");
const forceRagChk = document.getElementById("forceRagChk");

let sessionId = localStorage.getItem(LS_KEY) || uid();
localStorage.setItem(LS_KEY, sessionId);
sessionIdEl.textContent = sessionId;

function setHealth(ok) {
  healthDot.classList.toggle("up", !!ok);
  healthDot.classList.toggle("down", !ok);
}

async function checkHealth() {
  try {
    const r = await fetch("/health");
    setHealth(r.ok);
    return r.ok;
  } catch (e) {
    setHealth(false);
    return false;
  }
}

healthBtn.addEventListener("click", checkHealth);

newSessionBtn.addEventListener("click", () => {
  sessionId = uid();
  localStorage.setItem(LS_KEY, sessionId);
  sessionIdEl.textContent = sessionId;
  docsList.innerHTML = "";
  chatLog.innerHTML = "";
  checkHealth();
});

function toast(msg) {
  const b = document.createElement("div");
  b.style.position = "fixed";
  b.style.right = "16px";
  b.style.bottom = "16px";
  b.style.background = "rgba(15,23,42,.92)";
  b.style.border = "1px solid rgba(255,255,255,.12)";
  b.style.color = "#e5e7eb";
  b.style.padding = "10px 12px";
  b.style.borderRadius = "14px";
  b.style.boxShadow = "0 10px 30px rgba(0,0,0,.35)";
  b.style.maxWidth = "420px";
  b.style.zIndex = 9999;
  b.style.fontSize = "13px";
  b.textContent = msg;
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 3200);
}

function addBubble(role, text) {
  const el = document.createElement("div");
  el.className = "bubble " + (role === "user" ? "user" : "assistant");
  const who = document.createElement("div");
  who.className = "who";
  who.textContent = role === "user" ? "You" : "Assistant";
  const txt = document.createElement("div");
  txt.className = "txt";
  txt.textContent = text || "";
  el.appendChild(who);
  el.appendChild(txt);
  chatLog.appendChild(el);
  chatLog.scrollTop = chatLog.scrollHeight;
  return { bubble: el, txtEl: txt };
}

async function uploadFiles(files) {
  if (!files || files.length === 0) return;

  const form = new FormData();
  for (const f of files) form.append("files", f, f.name);

  const qs = new URLSearchParams({ user_id: sessionId, session_id: sessionId });

  const r = await fetch(`/docs/upload?${qs.toString()}`, {
    method: "POST",
    body: form,
  });

  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : {}; } catch {}

  if (!r.ok) {
    throw new Error((data && (data.detail || data.message)) || text || `HTTP ${r.status}`);
  }

  toast("Upload ok");
  await refreshDocs();
}

async function refreshDocs() {
  const qs = new URLSearchParams({ user_id: sessionId, session_id: sessionId });
  const r = await fetch(`/docs?${qs.toString()}`);
  const text = await r.text();

  let data = null;
  try { data = text ? JSON.parse(text) : []; } catch {
    throw new Error("Expected JSON from GET /docs, got: " + text.slice(0, 120));
  }

  if (!r.ok) throw new Error((data && data.detail) || text || `HTTP ${r.status}`);

  docsList.innerHTML = "";
  const docs = Array.isArray(data) ? data : [];

  if (docs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "hint";
    empty.textContent = "No documents indexed for this session.";
    docsList.appendChild(empty);
    return;
  }

  for (const d of docs) {
    const id = String(d.id || "");
    const name = String(d.name || id);

    const item = document.createElement("div");
    item.className = "item";

    const left = document.createElement("div");
    const t = document.createElement("div");
    t.className = "item-title";
    t.textContent = name;

    const sub = document.createElement("div");
    sub.className = "item-sub";
    sub.textContent = id;

    left.appendChild(t);
    left.appendChild(sub);

    const actions = document.createElement("div");
    actions.className = "item-actions";

    const del = document.createElement("button");
    del.className = "iconbtn danger";
    del.textContent = "Delete";
    del.addEventListener("click", async () => {
      if (!confirm("Delete this document group from Qdrant?")) return;
      try {
        await deleteDoc(id);
        await refreshDocs();
      } catch (e) {
        toast("Delete failed: " + e);
      }
    });

    actions.appendChild(del);

    item.appendChild(left);
    item.appendChild(actions);

    docsList.appendChild(item);
  }
}

async function deleteDoc(docId) {
  const r = await fetch(`/docs/${encodeURIComponent(docId)}`, { method: "DELETE" });
  const text = await r.text();
  if (!r.ok) throw new Error(text || `HTTP ${r.status}`);
  toast("Document deleted");
}

async function deleteAllDocs() {
  const qs = new URLSearchParams({ user_id: sessionId, session_id: sessionId });
  const r = await fetch(`/docs?${qs.toString()}`);
  const docs = await r.json().catch(() => []);
  for (const d of (Array.isArray(docs) ? docs : [])) {
    if (d?.id) await deleteDoc(String(d.id));
  }
  await refreshDocs();
  toast("All documents deleted");
}

refreshDocsBtn.addEventListener("click", () => refreshDocs().catch(e => toast("Refresh failed: " + e)));
deleteAllDocsBtn.addEventListener("click", async () => {
  if (!confirm("Delete ALL documents for this session from Qdrant?")) return;
  try { await deleteAllDocs(); } catch (e) { toast("Delete all failed: " + e); }
});

dropzone.addEventListener("dragenter", (e) => { e.preventDefault(); dropzone.classList.add("drag"); });
dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("drag"); });
dropzone.addEventListener("dragleave", (e) => { e.preventDefault(); dropzone.classList.remove("drag"); });
dropzone.addEventListener("drop", async (e) => {
  e.preventDefault();
  dropzone.classList.remove("drag");
  const files = e.dataTransfer?.files;
  if (!files || files.length === 0) return;
  try {
    await uploadFiles(Array.from(files));
  } catch (err) {
    toast("Upload failed: " + err);
  }
});

fileInput.addEventListener("change", async (e) => {
  const files = e.target.files;
  if (!files || files.length === 0) return;
  try {
    await uploadFiles(Array.from(files));
  } catch (err) {
    toast("Upload failed: " + err);
  } finally {
    fileInput.value = "";
  }
});

clearChatBtn.addEventListener("click", () => {
  chatLog.innerHTML = "";
  msgInput.value = "";
});

async function streamChat(message, onToken, onSources) {
  const payload = {
    message,
    user_id: sessionId,
    session_id: sessionId,
    use_rag: forceRagChk.checked ? true : false,
    history: [],
  };

  const r = await fetch("/chat/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "text/event-stream" },
    body: JSON.stringify(payload),
  });

  // Fallback to /chat if streaming is not available
  if (!r.ok || !r.body) {
    const rr = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const txt = await rr.text();
    let data = null;
    try { data = JSON.parse(txt); } catch {}
    if (!rr.ok) throw new Error((data && data.detail) || txt || `HTTP ${rr.status}`);
    if (onToken) onToken(data.answer || "");
    if (onSources) onSources(data.sources || []);
    return { answer: data.answer || "", sources: data.sources || [] };
  }

  const reader = r.body.getReader();
  const decoder = new TextDecoder("utf-8");

  let buffer = "";
  let eventName = "";
  let dataBuf = "";
  let answer = "";
  let sources = [];

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const l = line.trimEnd();
      if (l.startsWith("event:")) {
        eventName = l.slice(6).trim();
      } else if (l.startsWith("data:")) {
        dataBuf += l.slice(5);
      } else if (l === "") {
        // dispatch event
        if (eventName === "token") {
          answer += dataBuf;
          if (onToken) onToken(dataBuf);
        } else if (eventName === "sources") {
          try { sources = JSON.parse(dataBuf); } catch { sources = []; }
          if (onSources) onSources(sources);
        } else if (eventName === "done") {
          return { answer, sources };
        }
        eventName = "";
        dataBuf = "";
      }
    }
  }

  return { answer, sources };
}

async function onSend() {
  const message = (msgInput.value || "").trim();
  if (!message) return;

  msgInput.value = "";
  addBubble("user", message);

  const assistant = addBubble("assistant", "");
  sendBtn.disabled = true;

  let finalSources = [];

  try {
    await streamChat(
      message,
      (chunk) => { assistant.txtEl.textContent += chunk; },
      (sources) => { finalSources = sources || []; }
    );

    if (Array.isArray(finalSources) && finalSources.length) {
      assistant.txtEl.textContent += "\n\n---\nSources:\n" + finalSources.map(s => `- ${s.doc_name || s.doc_id || "doc"}`).join("\n");
    }
  } catch (err) {
    assistant.txtEl.textContent = "Error: " + err;
    toast("Chat failed: " + err);
  } finally {
    sendBtn.disabled = false;
  }
}

sendBtn.addEventListener("click", onSend);

msgInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    onSend();
  }
});

// init
checkHealth();
refreshDocs().catch(() => {});
