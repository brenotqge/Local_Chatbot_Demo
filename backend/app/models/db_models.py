from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlmodel import SQLModel, Field, Index


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(SQLModel, table=True):
    __tablename__ = "users"

    # Migration uses TEXT PK, so str is correct.
    # Generate UUIDs in-app.
    id: str = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True, nullable=False)

    # Use ONLY the unique index (avoid extra non-unique index).
    email: str = Field(nullable=False)

    password_hash: str = Field(nullable=False)

    display_name: Optional[str] = Field(default=None)
    is_active: bool = Field(default=True, nullable=False)

    created_at: datetime = Field(default_factory=utcnow, nullable=False)
    updated_at: datetime = Field(default_factory=utcnow, nullable=False)
    last_login_at: Optional[datetime] = Field(default=None, nullable=True)

    __table_args__ = (
        Index("ix_users_email_unique", "email", unique=True),
    )


class FileRecord(SQLModel, table=True):
    __tablename__ = "files"

    id: Optional[int] = Field(default=None, primary_key=True)

    file_id: str = Field(index=True, nullable=False)  # UUID per uploaded file

    user_id: str = Field(index=True, nullable=False)
    session_id: str = Field(index=True, nullable=False)

    file_name: str = Field(nullable=False)

    status: str = Field(default="uploaded", index=True, nullable=False)
    # uploaded | indexing | indexed | failed | deleted

    error: Optional[str] = Field(default=None, nullable=True)

    created_at: datetime = Field(default_factory=utcnow, nullable=False)
    updated_at: datetime = Field(default_factory=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_files_user_session", "user_id", "session_id"),
        Index("ix_files_file_id_user_session", "file_id", "user_id", "session_id", unique=True),
    )


class IngestionEvent(SQLModel, table=True):
    __tablename__ = "ingestion_events"

    id: Optional[int] = Field(default=None, primary_key=True)

    file_id: str = Field(index=True, nullable=False)
    user_id: str = Field(index=True, nullable=False)
    session_id: str = Field(index=True, nullable=False)

    event_type: str = Field(index=True, nullable=False)
    # uploaded | indexing_started | indexing_succeeded | indexing_failed | deleted

    message: Optional[str] = Field(default=None, nullable=True)
    created_at: datetime = Field(default_factory=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_ing_events_user_session", "user_id", "session_id"),
    )


class ChatSession(SQLModel, table=True):
    __tablename__ = "chat_sessions"

    id: Optional[int] = Field(default=None, primary_key=True)

    user_id: str = Field(index=True, nullable=False)
    session_id: str = Field(index=True, nullable=False)

    title: Optional[str] = Field(default=None, nullable=True)
    created_at: datetime = Field(default_factory=utcnow, nullable=False)
    updated_at: datetime = Field(default_factory=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_chat_sessions_user_session", "user_id", "session_id", unique=True),
    )


class ChatMessageRecord(SQLModel, table=True):
    __tablename__ = "chat_messages"

    id: Optional[int] = Field(default=None, primary_key=True)

    user_id: str = Field(index=True, nullable=False)
    session_id: str = Field(index=True, nullable=False)

    role: str = Field(nullable=False)  # user|assistant|system
    content: str = Field(nullable=False)

    created_at: datetime = Field(default_factory=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_chat_messages_user_session", "user_id", "session_id"),
    )


class ChatRun(SQLModel, table=True):
    __tablename__ = "chat_runs"

    id: Optional[int] = Field(default=None, primary_key=True)

    user_id: str = Field(index=True, nullable=False)
    session_id: str = Field(index=True, nullable=False)

    prompt: str = Field(nullable=False)
    answer: str = Field(nullable=False)

    use_rag: bool = Field(default=True, nullable=False)
    model: Optional[str] = Field(default=None, nullable=True)

    latency_ms: Optional[int] = Field(default=None, nullable=True)
    created_at: datetime = Field(default_factory=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_chat_runs_user_session", "user_id", "session_id"),
    )


class RetrievedSource(SQLModel, table=True):
    __tablename__ = "retrieved_sources"

    id: Optional[int] = Field(default=None, primary_key=True)

    # Optional improvement: add FK once you also add it in migrations.
    run_id: int = Field(index=True, nullable=False)

    doc_id: str = Field(nullable=False)
    doc_name: Optional[str] = Field(default=None, nullable=True)
    snippet: Optional[str] = Field(default=None, nullable=True)

    __table_args__ = (
        Index("ix_retrieved_sources_run", "run_id"),
    )
