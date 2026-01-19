"""
Routes for chat operations.

IMPORTANT:
- JSON-only endpoints for chat.
- File uploads are handled by /docs/upload (multipart).
- RAG activation is decided by the backend.
"""

import json
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from ..services.chat_service import ChatService
from ..models.schemas import ChatRequest, ChatResponse

router = APIRouter()


def get_chat_service():
    raise HTTPException(status_code=500, detail="Chat service not initialised")


def _reply_to_text(reply_obj) -> str:
    if reply_obj is None:
        return ""
    if isinstance(reply_obj, str):
        return reply_obj

    if hasattr(reply_obj, "text"):
        try:
            t = reply_obj.text
            if t:
                return t
        except Exception:
            pass

    if hasattr(reply_obj, "texts"):
        try:
            ts = reply_obj.texts or []
            if ts:
                return "\n".join([str(x) for x in ts if str(x).strip()])
        except Exception:
            pass

    return str(reply_obj)


def _doc_to_source(doc) -> dict:
    meta = getattr(doc, "meta", None) or {}
    doc_id = getattr(doc, "id", "") or ""
    doc_name = meta.get("source_file") or meta.get("name") or doc_id or "document"
    content = getattr(doc, "content", "") or ""
    snippet = content[:200] + ("…" if len(content) > 200 else "")
    return {"doc_id": doc_id, "doc_name": doc_name, "snippet": snippet}


@router.post("/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    chat_service: ChatService = Depends(get_chat_service),
):
    response = await chat_service.handle_chat(
        message=request.message,
        user_id=request.user_id,
        session_id=request.session_id,
        history=[turn.dict() for turn in request.history] if request.history else [],
        use_rag=True if request.use_rag is True else None,  # ignore False
        doc_groups=getattr(request, "doc_groups", None),
    )

    replies = response.get("replies", []) or []
    reply_text = _reply_to_text(replies[0]) if replies else ""

    raw_docs = response.get("documents", []) or []
    sources = []
    for doc in raw_docs:
        try:
            sources.append(_doc_to_source(doc))
        except Exception:
            sources.append({"doc_id": "", "doc_name": str(doc), "snippet": ""})

    return ChatResponse(
        answer=reply_text,
        sources=sources,
        spans=response.get("answers", []),
    )


@router.post("/chat/stream")
async def chat_stream(
    request: ChatRequest,
    chat_service: ChatService = Depends(get_chat_service),
):
    response = await chat_service.handle_chat(
        message=request.message,
        user_id=request.user_id,
        session_id=request.session_id,
        history=[turn.dict() for turn in request.history] if request.history else [],
        use_rag=True if request.use_rag is True else None,  # ignore False
        doc_groups=getattr(request, "doc_groups", None),
    )

    replies = response.get("replies", []) or []
    reply_text = _reply_to_text(replies[0]) if replies else ""

    raw_docs = response.get("documents", []) or []
    sources = []
    for doc in raw_docs:
        try:
            sources.append(_doc_to_source(doc))
        except Exception:
            sources.append({"doc_id": "", "doc_name": str(doc), "snippet": ""})

    async def event_generator():
        # Stream words, but preserve readability by explicitly including spaces between chunks.
        # We do NOT rely on trailing spaces (some clients trim them).
        words = reply_text.split()
        for i, w in enumerate(words):
            chunk = w if i == 0 else (" " + w)
            yield f"event: token\ndata: {chunk}\n\n"

        yield f"event: sources\ndata: {json.dumps(sources)}\n\n"
        yield "event: done\ndata: \n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")
