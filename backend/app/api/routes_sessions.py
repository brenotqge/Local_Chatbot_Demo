from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from app.auth.deps import get_current_user
from app.db.session import get_db_session
from app.models.db_models import (
    ChatSession,
    ChatMessageRecord,
    ChatRun,
    RetrievedSource,
    User,
    utcnow,
)
from app.models.schemas import SessionSummary, MessageOut, UpdateSessionRequest

router = APIRouter(prefix="/sessions", tags=["sessions"])


@router.get("", response_model=list[SessionSummary])
def list_sessions(
    db: Session = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    rows = db.exec(
        select(ChatSession)
        .where(ChatSession.user_id == current_user.id)
        .order_by(ChatSession.updated_at.desc())
    ).all()

    return [
        SessionSummary(
            session_id=s.session_id,
            title=s.title,
            created_at=s.created_at,
            updated_at=s.updated_at,
        )
        for s in rows
    ]


@router.get("/{session_id}/messages", response_model=list[MessageOut])
def get_messages(
    session_id: str,
    db: Session = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    sess = db.exec(
        select(ChatSession).where(
            ChatSession.user_id == current_user.id,
            ChatSession.session_id == session_id,
        )
    ).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")

    msgs = db.exec(
        select(ChatMessageRecord)
        .where(
            ChatMessageRecord.user_id == current_user.id,
            ChatMessageRecord.session_id == session_id,
        )
        .order_by(ChatMessageRecord.created_at.asc(), ChatMessageRecord.id.asc())
    ).all()

    return [
        MessageOut(id=m.id, role=m.role, content=m.content, created_at=m.created_at)
        for m in msgs
    ]


@router.patch("/{session_id}", response_model=SessionSummary)
def update_session(
    session_id: str,
    payload: UpdateSessionRequest,
    db: Session = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    title = (payload.title or "").strip()
    if not title:
        raise HTTPException(status_code=400, detail="Title cannot be empty")

    sess = db.exec(
        select(ChatSession).where(
            ChatSession.user_id == current_user.id,
            ChatSession.session_id == session_id,
        )
    ).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")

    sess.title = title
    sess.updated_at = utcnow()  # important for Phase 11 sidebar ordering
    db.add(sess)
    db.commit()
    db.refresh(sess)

    return SessionSummary(
        session_id=sess.session_id,
        title=sess.title,
        created_at=sess.created_at,
        updated_at=sess.updated_at,
    )


@router.delete("/{session_id}")
def delete_session(
    session_id: str,
    db: Session = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    sess = db.exec(
        select(ChatSession).where(
            ChatSession.user_id == current_user.id,
            ChatSession.session_id == session_id,
        )
    ).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")

    runs = db.exec(
        select(ChatRun).where(
            ChatRun.user_id == current_user.id,
            ChatRun.session_id == session_id,
        )
    ).all()

    run_ids = [r.id for r in runs if r.id is not None]

    if run_ids:
        sources = db.exec(
            select(RetrievedSource).where(RetrievedSource.run_id.in_(run_ids))
        ).all()
        for s in sources:
            db.delete(s)

    for r in runs:
        db.delete(r)

    msgs = db.exec(
        select(ChatMessageRecord).where(
            ChatMessageRecord.user_id == current_user.id,
            ChatMessageRecord.session_id == session_id,
        )
    ).all()
    for m in msgs:
        db.delete(m)

    db.delete(sess)

    db.commit()
    return {"ok": True}
