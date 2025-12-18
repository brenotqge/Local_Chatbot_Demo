"""
Custom Haystack components used in the RAG pipeline.

FIX:
- Haystack v2 requires explicit output socket typing via @component.output_types.
"""

import logging
from typing import List, Dict, Any, Optional

from haystack import component
from haystack.dataclasses import ChatMessage

logger = logging.getLogger("components")


@component
class ContextBuilder:
    """
    Build chat messages for the generator given the query, retrieved documents and conversation history.
    """

    def __init__(self, max_docs: int = 5) -> None:
        self.max_docs = max_docs

    @component.output_types(messages=List[ChatMessage])
    def run(
        self,
        query: str,
        documents: List[Any],
        history: Optional[List[Dict[str, str]]] = None,
        answers: Optional[List[Any]] = None,  # optional; unused (reader removed)
    ) -> Dict[str, List[ChatMessage]]:
        history = history or []
        documents = documents or []

        logger.info("[CONTEXT] Building context: docs=%d", len(documents))

        context_parts: List[str] = []
        for idx, doc in enumerate(documents[: self.max_docs]):
            meta = getattr(doc, "meta", None) or {}
            content = getattr(doc, "content", "") or ""
            snippet = (content[:200] + "…") if len(content) > 200 else content
            score = getattr(doc, "score", None)
            score_str = f"{score:.3f}" if isinstance(score, (int, float)) else "n/a"
            context_parts.append(
                f"- Doc[{idx}] (score={score_str}, source={meta.get('source_file')}): {snippet}"
            )

        context_text = "\n".join(context_parts) if context_parts else "No relevant context found."

        messages: List[ChatMessage] = [
            ChatMessage.from_system(
                "You are a helpful assistant. Use the provided context when relevant. "
                "If the context is insufficient, say so and ask for clarification."
            ),
            ChatMessage.from_user(f"Context:\n{context_text}"),
        ]

        for turn in history:
            role = (turn.get("role") or "").lower()
            content = turn.get("content") or ""
            if not content:
                continue
            if role == "user":
                messages.append(ChatMessage.from_user(content))
            elif role == "assistant":
                messages.append(ChatMessage.from_assistant(content))

        messages.append(ChatMessage.from_user(query))

        return {"messages": messages}
