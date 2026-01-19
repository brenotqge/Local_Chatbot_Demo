from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple
import base64

from haystack.dataclasses import ChatMessage
from haystack_integrations.components.generators.ollama import OllamaChatGenerator

from app.core.logging import get_logger

logger = get_logger(__name__)


def _safe_str(x: Any) -> str:
    if x is None:
        return ""
    if isinstance(x, str):
        return x
    return str(x)


def _extract_text(value: Any) -> str:
    """
    Best-effort extractor for history content coming from:
    - plain string
    - dicts like {"text": "..."} or {"content": "..."}
    - lists like [{"text": "..."}, ...]
    """
    if value is None:
        return ""
    if isinstance(value, str):
        return value

    if isinstance(value, list):
        parts: List[str] = []
        for item in value:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                t = item.get("text") or item.get("content") or item.get("message")
                if t is not None:
                    parts.append(_safe_str(t))
            else:
                parts.append(_safe_str(item))
        return "\n".join(p for p in parts if p.strip())

    if isinstance(value, dict):
        t = value.get("text") or value.get("content") or value.get("message")
        return _safe_str(t)

    return _safe_str(value)


def _parse_history_item(item: Any) -> Optional[Tuple[str, str]]:
    """
    Accept common history formats:
      - {"role": "...", "content": "..."} (or "text"/"message")
      - {"role": "...", "content": [{"text": "..."}]}
      - ("user","hi") or ["assistant","..."]
      - "hi" (assumed user)
    Returns (role, content) or None.
    """
    if item is None:
        return None

    if isinstance(item, str):
        return ("user", item)

    if isinstance(item, (tuple, list)) and len(item) >= 2:
        role = _safe_str(item[0]).lower() or "user"
        content = _extract_text(item[1])
        return (role, content) if content.strip() else None

    if isinstance(item, dict):
        role = _safe_str(item.get("role")).lower() or "user"
        content_raw = item.get("content")
        if content_raw is None:
            content_raw = item.get("text") or item.get("message")
        content = _extract_text(content_raw)
        return (role, content) if content.strip() else None

    return ("user", _safe_str(item))


def _decode_group_ids(group_ids: List[str]) -> List[str]:
    """
    Your /docs endpoint returns IDs like:
      group:<session_id>:<user_id>:<base64url(source_file)>

    We decode them back into source_file names so we can filter:
      meta.source_file == "<decoded name>"
    """

    def _b64d(s: str) -> str:
        pad = "=" * ((4 - (len(s) % 4)) % 4)
        return base64.urlsafe_b64decode((s + pad).encode("ascii")).decode("utf-8")

    out: List[str] = []
    seen = set()

    for gid in group_ids or []:
        if not isinstance(gid, str) or not gid.startswith("group:"):
            continue
        parts = gid.split(":", 3)
        if len(parts) != 4:
            continue

        _, _session, _user, b64name = parts
        try:
            name = _b64d(b64name)
        except Exception:
            continue

        if name and name not in seen:
            out.append(name)
            seen.add(name)

    return out

def _selected_file_ids(doc_groups: Optional[List[str]]) -> List[str]:
    out: List[str] = []
    seen = set()
    for x in doc_groups or []:
        if not isinstance(x, str):
            continue
        if x.startswith("legacy:") or x.startswith("group:"):
            continue
        if x not in seen:
            out.append(x)
            seen.add(x)
    return out


def _filters_for_session(
    user_id: Optional[str],
    session_id: str,
    doc_groups: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Haystack filter dict targeting Qdrant payload fields.
    Base: meta.session_id always, meta.user_id if provided.
    If doc_groups is provided and non-empty, restrict to the selected source files.
    """
    conditions: List[Dict[str, Any]] = [
        {"field": "meta.session_id", "operator": "==", "value": session_id}
    ]
    if user_id:
        conditions.append({"field": "meta.user_id", "operator": "==", "value": user_id})

        file_ids = _selected_file_ids(doc_groups)
        if file_ids:
            conditions.append(
                {
                    "operator": "OR",
                    "conditions": [
                        {"field": "meta.file_id", "operator": "==", "value": fid}
                        for fid in file_ids
                    ],
                }
            )

    return {"operator": "AND", "conditions": conditions}



class ChatService:
    """
    Routing policy:
      - If the session has indexed docs -> use RAG pipeline
      - Else -> direct chat
    """

    def __init__(
        self,
        direct_generator: OllamaChatGenerator,
        rag_pipeline: Any = None,
        document_store: Any = None,
        system_prompt: Optional[str] = None,
    ):
        self.direct_generator = direct_generator
        self.rag_pipeline = rag_pipeline
        self.document_store = document_store
        self.system_prompt = system_prompt


    async def handle_chat(
        self,
        message: str,
        user_id: Optional[str] = None,
        session_id: Optional[str] = None,
        history: Optional[Any] = None,
        use_rag: Optional[bool] = None,
        doc_groups: Optional[List[str]] = None,
        **kwargs: Any,
    ) -> Dict[str, Any]:
        msg = _safe_str(message).strip()
        logger.info("[CHAT] user_id=%s session_id=%s message=%r", user_id, session_id, msg)

        # Only treat use_rag=True as a force/hint. Ignore False.
        force_rag = (use_rag is True)

        # If no pipeline, always direct
        if self.rag_pipeline is None:
            logger.info("[CHAT] No rag_pipeline configured => DIRECT")
            return await self._handle_direct_chat(message=msg, history=history)

        # If client explicitly says "no docs selected", force DIRECT
        if doc_groups is not None and len(doc_groups) == 0:
            logger.info("[CHAT] doc_groups=[] => forcing DIRECT")
            return await self._handle_direct_chat(message=msg, history=history)

        # IMPORTANT: rag_active should reflect the selected set (if provided)
        rag_active = await self._is_rag_active(user_id=user_id, session_id=session_id, doc_groups=doc_groups)

        if force_rag:
            logger.info("[CHAT] use_rag=True => attempting RAG (rag_active=%s)", rag_active)
            return await self._handle_rag_chat(
                message=msg,
                history=history,
                user_id=user_id,
                session_id=session_id,
                doc_groups=doc_groups,
                **kwargs,
            )

        if rag_active:
            logger.info("[CHAT] Auto-selected RAG (docs exist for session_id=%s, selection=%s)", session_id, bool(doc_groups))
            return await self._handle_rag_chat(
                message=msg,
                history=history,
                user_id=user_id,
                session_id=session_id,
                doc_groups=doc_groups,
                **kwargs,
            )

        logger.info("[CHAT] Auto-selected DIRECT (no docs for session_id=%s, selection=%s)", session_id, bool(doc_groups))
        return await self._handle_direct_chat(message=msg, history=history)


    async def _is_rag_active(self, user_id: Optional[str], session_id: Optional[str], doc_groups: Optional[List[str]] = None) -> bool:
        """
        Prefer filter_documents(filters=...) which is widely supported.
        Returns True if at least one Document exists for this session.
        """
        if not session_id or self.document_store is None:
            return False

        filters = _filters_for_session(user_id=user_id, session_id=session_id, doc_groups=doc_groups)

        try:
            if hasattr(self.document_store, "filter_documents"):
                docs = self.document_store.filter_documents(filters=filters)
                return bool(docs)
        except Exception as e:
            logger.warning("[CHAT] filter_documents failed; defaulting to DIRECT. err=%r", e)

        return False

    async def _handle_direct_chat(self, message: str, history: Optional[Any]) -> Dict[str, Any]:
        messages = self._build_messages(message=message, history=history)

        fixed: List[ChatMessage] = []
        for m in messages:
            if isinstance(m, ChatMessage):
                fixed.append(m)
            elif isinstance(m, dict):
                parsed = _parse_history_item(m)
                if parsed:
                    role, content = parsed
                    fixed.append(self._role_to_chatmessage(role, content))
                else:
                    fixed.append(ChatMessage.from_user(_safe_str(m)))
            else:
                fixed.append(ChatMessage.from_user(_safe_str(m)))

        # OllamaChatGenerator.run expects messages=List[ChatMessage]
        result = self.direct_generator.run(messages=fixed)

        replies = result.get("replies") or []
        if not replies and "reply" in result:
            replies = [result["reply"]]

        return {
            "replies": replies,
            "documents": result.get("documents", []) or [],
            "answers": result.get("answers", []) or [],
            "mode": "direct",
        }

    async def _handle_rag_chat(
        self,
        message: str,
        history: Optional[Any],
        user_id: Optional[str],
        session_id: Optional[str],
        doc_groups: Optional[List[str]] = None,
        **kwargs: Any,
    ) -> Dict[str, Any]:
        if self.rag_pipeline is None:
            return await self._handle_direct_chat(message=message, history=history)

        filters = _filters_for_session(user_id=user_id, session_id=session_id, doc_groups=doc_groups) if session_id else None

        payload_base = {
            "text_embedder": {"text": message},
            "prompt_builder": {"query": message},
        }
        if filters:
            payload_base["retriever"] = {"filters": filters}

        def _comp(result: Any, name: str) -> Dict[str, Any]:
            if not isinstance(result, dict):
                return {}
            v = result.get(name)
            return v if isinstance(v, dict) else {}

        try:
            data = {**payload_base, **(kwargs or {})}
            result = self.rag_pipeline.run(data=data)

            gen = _comp(result, "generator")
            ret = _comp(result, "retriever")
            # Some Haystack versions can also place keys at top-level; keep fallbacks.
            replies = (gen.get("replies") or result.get("replies") or []) or []
            documents = (ret.get("documents") or result.get("documents") or []) or []
            answers = (result.get("answers") or _comp(result, "reader").get("answers") or []) or []

            logger.info("[CHAT] RAG ok: retrieved_docs=%d replies=%d", len(documents), len(replies))

            return {
                "replies": replies,
                "documents": documents,
                "answers": answers,
                "mode": "rag",
            }

        except Exception as e:
            logger.error("[CHAT] RAG run attempt#1 failed; retrying with merged kwargs. err=%r", e)

        # Attempt 2: merge kwargs again defensively, then fallback to DIRECT if it fails.
        try:
            data = dict(payload_base)
            data.update(kwargs or {})
            result = self.rag_pipeline.run(data=data)

            gen = _comp(result, "generator")
            ret = _comp(result, "retriever")
            replies = (gen.get("replies") or result.get("replies") or []) or []
            documents = (ret.get("documents") or result.get("documents") or []) or []
            answers = (result.get("answers") or _comp(result, "reader").get("answers") or []) or []

            logger.info("[CHAT] RAG ok(2): retrieved_docs=%d replies=%d", len(documents), len(replies))

            return {
                "replies": replies,
                "documents": documents,
                "answers": answers,
                "mode": "rag",
            }
        except Exception as e2:
            logger.error("[CHAT] RAG run attempt#2 failed; falling back to DIRECT. err=%r", e2)
            return await self._handle_direct_chat(message=message, history=history)

    def _role_to_chatmessage(self, role: str, content: str) -> ChatMessage:
        r = (role or "user").lower()
        if r in {"assistant", "ai"}:
            return ChatMessage.from_assistant(content)
        if r == "system":
            return ChatMessage.from_system(content)
        return ChatMessage.from_user(content)

    def _build_messages(self, message: str, history: Optional[Any]) -> List[ChatMessage]:
        msgs: List[ChatMessage] = []

        if self.system_prompt:
            msgs.append(ChatMessage.from_system(self.system_prompt))

        if history is None:
            history_items: List[Any] = []
        elif isinstance(history, list):
            history_items = history
        else:
            history_items = [history]

        for item in history_items:
            parsed = _parse_history_item(item)
            if not parsed:
                continue
            role, content = parsed
            content = content.strip()
            if not content:
                continue
            msgs.append(self._role_to_chatmessage(role, content))

        msgs.append(ChatMessage.from_user(_safe_str(message)))
        return msgs
