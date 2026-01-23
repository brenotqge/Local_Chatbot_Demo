"""
Custom Haystack components used in the RAG pipeline.

FIX:
- Haystack v2 requires explicit output socket typing via @component.output_types.
"""

import logging
from typing import List, Dict, Any, Optional, Tuple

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

@component
class GroupDocsByFile:
    def __init__(
        self,
        max_files: int = 8,
        max_chunks_per_file: int = 12,
        max_chars_per_chunk: int = 2400,
        max_total_chars: int = 30000,
    ) -> None:
        self.max_files = max_files
        self.max_chunks_per_file = max_chunks_per_file
        self.max_chars_per_chunk = max_chars_per_chunk
        self.max_total_chars = max_total_chars

    @component.output_types(context=str)
    def run(self, documents: List[Any]) -> Dict[str, str]:
        documents = documents or []

        groups: Dict[str, List[Any]] = {}
        group_order: List[str] = []

        def _group_key(doc: Any):
            meta = getattr(doc, "meta", None) or {}
            file_id = meta.get("file_id")
            file_name = meta.get("file_name") or meta.get("source_file") or meta.get("name") or "unknown"
            return (str(file_id) if file_id else str(file_name), str(file_name))

        for doc in documents:
            gid, _ = _group_key(doc)
            if gid not in groups:
                groups[gid] = []
                group_order.append(gid)
            groups[gid].append(doc)

        def _best_score(gid: str) -> float:
            best = None
            for d in groups.get(gid, []):
                s = getattr(d, "score", None)
                if isinstance(s, (int, float)):
                    best = s if best is None else max(best, s)
            return float(best) if best is not None else -1.0

        group_order.sort(key=_best_score, reverse=True)
        group_order = group_order[: self.max_files]

        parts: List[str] = []
        used_chars = 0

        for idx, gid in enumerate(group_order, start=1):
            docs_in_group = groups[gid][: self.max_chunks_per_file]
            if not docs_in_group:
                continue

            meta0 = getattr(docs_in_group[0], "meta", None) or {}
            file_name = meta0.get("file_name") or meta0.get("source_file") or meta0.get("name") or gid
            file_id = meta0.get("file_id") or gid

            header = f"FILE {idx}: {file_name} (file_id={file_id})\n"
            if self.max_total_chars and used_chars + len(header) > self.max_total_chars:
                break
            parts.append(header.rstrip("\n"))
            used_chars += len(header)

            for j, d in enumerate(docs_in_group, start=1):
                content = getattr(d, "content", "") or ""
                if self.max_chars_per_chunk and len(content) > self.max_chars_per_chunk:
                    content = content[: self.max_chars_per_chunk] + "\n[...truncated...]"

                block = f"[chunk {j}] {content}\n"
                if self.max_total_chars and used_chars + len(block) > self.max_total_chars:
                    parts.append("[...context budget reached...]")
                    used_chars = self.max_total_chars
                    break

                parts.append(block.rstrip("\n"))
                used_chars += len(block)

            if self.max_total_chars and used_chars >= self.max_total_chars:
                break

            parts.append("")  # separator

        context = "\n".join(parts).strip() if parts else "NO CONTEXT AVAILABLE"
        return {"context": context}