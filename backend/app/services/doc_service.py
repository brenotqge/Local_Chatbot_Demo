"""
Service responsible for document ingestion.

Fixes:
- Use Pipeline.run(data=...) and per-file meta passed to converter.
- Robustly read Pipeline.run outputs (component outputs are nested by component name).
- If writer gets empty docs (observed in logs), fallback to manual write from embedder output.
- If zero docs are written, raise so frontend can report failure.
"""

import os
import time
import logging
import uuid
from typing import List, Dict, Any, Optional

from fastapi import UploadFile, HTTPException
from haystack import Pipeline
from haystack_integrations.document_stores.qdrant import QdrantDocumentStore

logger = logging.getLogger("doc_service")


def build_meta_filters(user_id: str, session_id: str) -> Dict[str, Any]:
    return {
        "operator": "AND",
        "conditions": [
            {"field": "meta.user_id", "operator": "==", "value": user_id},
            {"field": "meta.session_id", "operator": "==", "value": session_id},
        ],
    }


class DocumentService:
    def __init__(
        self,
        indexing_pipeline: Pipeline,
        document_store: QdrantDocumentStore,
        temp_dir: str = "/tmp",
    ) -> None:
        self.indexing_pipeline = indexing_pipeline
        self.document_store = document_store
        self.temp_dir = temp_dir
        os.makedirs(self.temp_dir, exist_ok=True)

    async def index_files(self, files: List[UploadFile], user_id: str, session_id: str) -> dict:
        start_time = time.perf_counter()
        file_names = [f.filename for f in files]

        logger.info(
            "[INDEX] Starting indexing files=%s user_id=%s session_id=%s",
            file_names,
            user_id,
            session_id,
        )

        paths: List[str] = []
        metas: List[Dict[str, Any]] = []

        for upload in files:
            contents = await upload.read()
            orig_name = os.path.basename(upload.filename or "upload.bin")
            file_id = str(uuid.uuid4())
            path = os.path.join(self.temp_dir, f"{session_id}_{user_id}_{orig_name}")

            with open(path, "wb") as out:
                out.write(contents)

            paths.append(path)
            metas.append(
                {
                    "user_id": user_id,
                    "session_id": session_id,
                    "source_file": orig_name,
                    "file_id": file_id,
                    "file_name": orig_name,
                    "uploaded_at": time.time(),
                }
            )

        logger.info("[INDEX] Saved %d files to %s", len(paths), self.temp_dir)

        pipeline_start = time.perf_counter()

        # IMPORTANT: component outputs are nested by component name.
        # Your logs show component names: converter, router, pdf, joiner, preprocessor,
        # splitter, cleaner, embedder, writer.
        try:
            result = self.indexing_pipeline.run(
                data={
                    "converter": {
                        "sources": paths,
                        # Many Haystack converters accept list[dict] meta aligned to sources.
                        # If your converter only supports dict, change metas -> {"user_id":..., "session_id":...}
                        "meta": metas,
                    }
                }
            )
        except Exception as e:
            logger.exception("[INDEX] Pipeline failed: %r", e)
            raise HTTPException(status_code=500, detail=f"Indexing pipeline failed: {e!r}")

        pipeline_ms = (time.perf_counter() - pipeline_start) * 1000
        total_ms = (time.perf_counter() - start_time) * 1000

        def _comp(name: str) -> Dict[str, Any]:
            v = result.get(name) if isinstance(result, dict) else None
            return v if isinstance(v, dict) else {}

        docs_pdf = _comp("pdf").get("documents") or []
        docs_joined = _comp("joiner").get("documents") or []
        docs_clean = _comp("cleaner").get("documents") or []
        docs_embed = _comp("embedder").get("documents") or []

        writer_out = _comp("writer")
        docs_written = writer_out.get("documents_written")
        if docs_written is None:
            # Some versions/components name it slightly differently; keep conservative.
            docs_written = writer_out.get("documents_written_count")

        # Normalize counts
        n_pdf = len(docs_pdf) if isinstance(docs_pdf, list) else 0
        n_join = len(docs_joined) if isinstance(docs_joined, list) else 0
        n_clean = len(docs_clean) if isinstance(docs_clean, list) else 0
        n_embed = len(docs_embed) if isinstance(docs_embed, list) else 0
        n_written = int(docs_written) if isinstance(docs_written, int) else 0

        # Fallback: if writer wrote 0 but embedder produced docs, write manually.
        # This directly fixes the case: "Calling QdrantDocumentStore.write_documents() with empty list"
        if n_written == 0 and n_embed > 0:
            try:
                self.document_store.write_documents(docs_embed)
                n_written = n_embed
                logger.warning("[INDEX] Writer wrote 0; fallback manual write succeeded (n=%d)", n_written)
            except Exception as e:
                logger.exception("[INDEX] Manual write fallback failed: %r", e)
                raise HTTPException(status_code=500, detail=f"Manual write failed: {e!r}")

        logger.info(
            "[INDEX] Completed. docs_pdf=%d docs_joined=%d docs_clean=%d docs_embedded=%d docs_written=%d "
            "pipeline_ms=%.1f total_ms=%.1f user_id=%s session_id=%s",
            n_pdf,
            n_join,
            n_clean,
            n_embed,
            n_written,
            pipeline_ms,
            total_ms,
            user_id,
            session_id,
        )

        for path in paths:
            try:
                os.remove(path)
            except OSError:
                pass

        # IMPORTANT: if nothing was written, treat as failure (frontend must show failed).
        if n_written == 0:
            raise HTTPException(
                status_code=422,
                detail=(
                    "No documents were written to the DocumentStore. "
                    "The PDF may have extracted empty text or the pipeline wiring produced zero documents."
                ),
            )

        # Return a compact, stable response for the frontend
        return {
            "docs_written": n_written,
            "docs_embedded": n_embed,
            "docs_clean": n_clean,
            "docs_joined": n_join,
            "docs_pdf": n_pdf,
        }

    def list_documents(self, user_id: str, session_id: str) -> list:
        filters = build_meta_filters(user_id=user_id, session_id=session_id)

        docs = self.document_store.filter_documents(filters=filters)

        results = []
        for d in docs:
            meta = getattr(d, "meta", None) or {}
            name = meta.get("source_file") or meta.get("name") or getattr(d, "id", "")
            results.append({"id": getattr(d, "id", ""), "name": name, "size": 0, "status": "indexed"})
        return results

    def delete_document(self, doc_id: str) -> None:
        self.document_store.delete_documents(ids=[doc_id])
        logger.info("[DOCS] Deleted document id=%s", doc_id)

    def reindex_documents(self, user_id: str, session_id: str) -> None:
        logger.info("[DOCS] Reindex requested user_id=%s session_id=%s (no-op)", user_id, session_id)
        return
