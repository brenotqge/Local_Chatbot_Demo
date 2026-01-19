"""
Pydantic models used for request and response bodies in the API. Defining
these models separately helps with validation, documentation and ensures
that our service contracts are explicit.
"""

from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any


class ChatTurn(BaseModel):
    """Represents a single turn in the conversation history."""
    role: str = Field(..., description="Role of the speaker: 'user' or 'assistant'")
    content: str = Field(..., description="Content of the message")


class ChatRequest(BaseModel):
    """Request model for the chat endpoint."""
    message: str = Field(..., description="The user's message")
    user_id: str = Field(..., description="Identifier of the user")
    session_id: str = Field(..., description="Identifier of the session")
    use_rag: Optional[bool] = Field(
        False, description="Whether to force RAG even if no files are uploaded"
    )
    history: Optional[List[ChatTurn]] = Field(
        None, description="List of previous chat turns"
    )
    doc_groups: Optional[List[str]] = Field(
    None,
    description="Optional list of doc group IDs to use as context. If provided as an empty list, disables RAG for this request.",
    )


class ChatResponse(BaseModel):
    """Response model for the chat endpoint."""
    answer: str = Field(..., description="Assistant's reply to the user")
    sources: List[Any] = Field([], description="List of source documents used")
    spans: List[Any] = Field([], description="List of answer spans from ExtractiveReader")