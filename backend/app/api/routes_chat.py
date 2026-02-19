"""
Routes for chat operations.

IMPORTANT:
- JSON-only endpoints for chat.
- File uploads are handled by /docs/upload (multipart).
- RAG activation is decided by the backend.
"""

import json
import time
from typing import Any, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select

from app.auth.deps import get_current_user
from app.core import config as app_config
from app.db.session import get_db_session
from app.models.db_models import (
    ChatMessageRecord,
    ChatRun,
    ChatSession,
    RetrievedSource,
    User,
    utcnow,
)

from ..models.schemas import ChatRequest, ChatResponse
from ..services.chat_service import ChatService

router = APIRouter()


def get_chat_service() -> ChatService:
    # Your app likely overrides this via dependency injection in main.py.
    raise HTTPException(status_code=500, detail="Chat service not initialised")


def _reply_to_text(reply_obj: Any) -> str:
    if reply_obj is None:
        return ""
    if isinstance(reply_obj, str):
        return reply_obj

    # Haystack reply objects often expose `.text` or `.texts`
    if hasattr(reply_obj, "text"):
        try:
            t = getattr(reply_obj, "text")
            if t:
                return str(t)
        except Exception:
            pass

    if hasattr(reply_obj, "texts"):
        try:
            ts = getattr(reply_obj, "texts") or []
            if ts:
                return "\n".join([str(x) for x in ts if str(x).strip()])
        except Exception:
            pass

    return str(reply_obj)


def _doc_to_source(doc: Any) -> dict:
    meta = getattr(doc, "meta", None) or {}
    doc_id = getattr(doc, "id", "") or ""
    doc_name = meta.get("source_file") or meta.get("name") or doc_id or "document"
    content = getattr(doc, "content", "") or ""
    snippet = content[:200] + ("…" if len(content) > 200 else "")
    return {"doc_id": str(doc_id), "doc_name": str(doc_name), "snippet": snippet}


def _persist_chat_run(
    db: Session,
    *,
    user_id: str,
    session_id: str,
    prompt: str,
    answer: str,
    sources: List[dict],
    latency_ms: Optional[int],
    used_rag: Optional[bool] = None,
) -> None:
    """
    Persistence:
    - ensure ChatSession exists
    - append ChatMessageRecord for user + assistant
    - create ChatRun
    - create RetrievedSource entries
    """
    sess = db.exec(
        select(ChatSession).where(
            ChatSession.user_id == user_id,
            ChatSession.session_id == session_id,
        )
    ).first()

    now = utcnow()

    if not sess:
        default_title = (prompt or "").strip()[:60] or None
        sess = ChatSession(
            user_id=user_id,
            session_id=session_id,
            title=default_title,
            created_at=now,
            updated_at=now,
        )
        db.add(sess)
    else:
        if not sess.title:
            sess.title = (prompt or "").strip()[:60] or None
        sess.updated_at = now
        db.add(sess)

    # Messages
    db.add(
        ChatMessageRecord(
            user_id=user_id,
            session_id=session_id,
            role="user",
            content=prompt,
            created_at=now,
        )
    )
    db.add(
        ChatMessageRecord(
            user_id=user_id,
            session_id=session_id,
            role="assistant",
            content=answer,
            created_at=now,
        )
    )

    # Run
    run = ChatRun(
        user_id=user_id,
        session_id=session_id,
        prompt=prompt,
        answer=answer,
        use_rag=True if used_rag is None else bool(used_rag),
        model=getattr(app_config, "GENERATION_MODEL", None),
        latency_ms=latency_ms,
        created_at=now,
    )
    db.add(run)

    db.commit()
    db.refresh(run)

    # Sources
    for s in sources:
        db.add(
            RetrievedSource(
                run_id=run.id,
                doc_id=str(s.get("doc_id", "") or ""),
                doc_name=s.get("doc_name"),
                snippet=s.get("snippet"),
            )
        )

    db.commit()


@router.post("/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    chat_service: ChatService = Depends(get_chat_service),
    db: Session = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    t0 = time.perf_counter()

    user_id = current_user.id  # never trust client-provided user_id

    response = await chat_service.handle_chat(
        message=request.message,
        user_id=user_id,
        session_id=request.session_id,
        history=[turn.dict() for turn in request.history] if request.history else [],
        use_rag=True if request.use_rag is True else None,  # ignore False; backend decides
        doc_groups=getattr(request, "doc_groups", None),
    )

    latency_ms = int((time.perf_counter() - t0) * 1000)

    replies = response.get("replies", []) or []
    reply_text = _reply_to_text(replies[0]) if replies else ""

    raw_docs = response.get("documents", []) or []
    sources: List[dict] = []
    for doc in raw_docs:
        try:
            sources.append(_doc_to_source(doc))
        except Exception:
            sources.append({"doc_id": "", "doc_name": str(doc), "snippet": ""})

    try:
        _persist_chat_run(
            db,
            user_id=user_id,
            session_id=request.session_id,
            prompt=request.message,
            answer=reply_text,
            sources=sources,
            latency_ms=latency_ms,
            used_rag=None,
        )
    except Exception:
        db.rollback()

    return ChatResponse(
        answer=reply_text,
        sources=sources,
        spans=response.get("answers", []),
    )


@router.post("/chat/stream")
async def chat_stream(
    request: ChatRequest,
    chat_service: ChatService = Depends(get_chat_service),
    db: Session = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    t0 = time.perf_counter()

    user_id = current_user.id

    response = await chat_service.handle_chat(
        message=request.message,
        user_id=user_id,
        session_id=request.session_id,
        history=[turn.dict() for turn in request.history] if request.history else [],
        use_rag=True if request.use_rag is True else None,
        doc_groups=getattr(request, "doc_groups", None),
    )

    latency_ms = int((time.perf_counter() - t0) * 1000)

    replies = response.get("replies", []) or []
    reply_text = _reply_to_text(replies[0]) if replies else ""

    raw_docs = response.get("documents", []) or []
    sources: List[dict] = []
    for doc in raw_docs:
        try:
            sources.append(_doc_to_source(doc))
        except Exception:
            sources.append({"doc_id": "", "doc_name": str(doc), "snippet": ""})

    try:
        _persist_chat_run(
            db,
            user_id=user_id,
            session_id=request.session_id,
            prompt=request.message,
            answer=reply_text,
            sources=sources,
            latency_ms=latency_ms,
            used_rag=None,
        )
    except Exception:
        db.rollback()

    async def event_generator():
        # Fake streaming for now: split answer into words and emit tokens.
        words = reply_text.split()
        for i, w in enumerate(words):
            chunk = w if i == 0 else (" " + w)
            yield f"event: token\ndata: {chunk}\n\n"

        yield f"event: sources\ndata: {json.dumps(sources)}\n\n"
        yield "event: done\ndata: \n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")
