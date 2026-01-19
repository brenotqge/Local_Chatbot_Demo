from __future__ import annotations

import inspect
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel

from app.core.logging import get_logger
from app.services.doc_service import DocumentService

import base64

logger = get_logger(__name__)
router = APIRouter()


# Overridden in main.py on startup
def get_doc_service() -> DocumentService:
    raise HTTPException(status_code=500, detail="Document service not initialised")


class DocItem(BaseModel):
    id: str
    name: str
    session_id: Optional[str] = None
    user_id: Optional[str] = None


class UploadResponse(BaseModel):
    ok: bool = True
    docs_indexed: int = 0


class DeleteResponse(BaseModel):
    ok: bool = True
    deleted: int = 0


class ReindexResponse(BaseModel):
    ok: bool = True


def _filters_for_session(session_id: str, user_id: Optional[str] = None) -> Dict[str, Any]:
    cond = [{"field": "meta.session_id", "operator": "==", "value": session_id}]
    if user_id:
        cond.append({"field": "meta.user_id", "operator": "==", "value": user_id})
    return {"operator": "AND", "conditions": cond}


def _filters_for_user(user_id: str) -> Dict[str, Any]:
    return {"operator": "AND", "conditions": [{"field": "meta.user_id", "operator": "==", "value": user_id}]}


def _doc_to_item(doc: Any) -> DocItem:
    meta = getattr(doc, "meta", None) or {}
    doc_id = getattr(doc, "id", "") or ""
    name = meta.get("source_file") or meta.get("name") or doc_id or "document"
    return DocItem(
        id=str(doc_id),
        name=str(name),
        session_id=meta.get("session_id"),
        user_id=meta.get("user_id"),
    )


async def _maybe_await(value):
    if inspect.isawaitable(value):
        return await value
    return value


def _pick_method(obj: Any, names: List[str]):
    for n in names:
        fn = getattr(obj, n, None)
        if callable(fn):
            return fn
    return None


@router.get("/docs", response_model=List[DocItem])
async def list_docs(
    session_id: str = Query(...),
    user_id: Optional[str] = Query(None),
    scope: str = Query("session", pattern="^(session|user)$"),
    doc_service: DocumentService = Depends(get_doc_service),
):
    """
    Returns one DocItem per uploaded file, even if it was split into many chunks.
    We group chunks by meta.source_file.
    """
    try:
        document_store = getattr(doc_service, "document_store", None)
        if document_store is None:
            raise RuntimeError("doc_service has no document_store")

        if not hasattr(document_store, "filter_documents"):
            raise RuntimeError("document_store has no filter_documents()")

        if scope == "user":
            if not user_id:
                raise HTTPException(status_code=400, detail="user_id is required for scope=user")
            filters = _filters_for_user(user_id=user_id)
        else:
            filters = _filters_for_session(session_id=session_id, user_id=user_id)
        docs = document_store.filter_documents(filters=filters) or []
        docs = docs[:2000]

        def _b64(s: str) -> str:
            return base64.urlsafe_b64encode(s.encode("utf-8")).decode("ascii").rstrip("=")

        groups: Dict[str, List[Any]] = {}
        for d in docs:
            meta = getattr(d, "meta", None) or {}
            fid = meta.get("file_id")
            key = str(fid) if fid else f"legacy:{meta.get('source_file') or meta.get('name') or 'document'}"
            groups.setdefault(key, []).append(d)

        items: List[DocItem] = []
        for src_name, chunk_docs in sorted(groups.items(), key=lambda x: x[0].lower()):
            chunk_count = len(chunk_docs)
            # Determine display name from meta
            sample_meta = getattr(chunk_docs[0], "meta", None) or {}
            file_name = sample_meta.get("file_name") or sample_meta.get("source_file") or src_name
            display_name = f"{file_name} ({chunk_count} chunks)" if chunk_count > 1 else str(file_name)

            # Prefer returning stable file_id as id
            file_id = sample_meta.get("file_id")
            returned_id = str(file_id) if file_id else f"legacy:{file_name}"

            items.append(
                DocItem(
                    id=returned_id,
                    name=display_name,
                    session_id=session_id,
                    user_id=user_id,
                )
            )

        return items

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[DOCS] list_docs failed session_id=%s user_id=%s err=%r", session_id, user_id, e)
        raise HTTPException(status_code=500, detail="Failed to list documents")



@router.post("/docs/upload", response_model=UploadResponse)
async def upload_docs(
    session_id: str = Query(...),
    user_id: str = Query(...),
    files: List[UploadFile] = File(...),
    doc_service: DocumentService = Depends(get_doc_service),
):
    """
    Multipart upload endpoint expected by frontend:
      - field name: files
      - query params: user_id, session_id
    """
    try:
        if not files:
            raise HTTPException(status_code=400, detail="No files provided")

        # Try common service method names (keeps this route resilient to refactors)
        index_fn = _pick_method(doc_service, ["index_files", "index", "ingest", "upload_and_index", "handle_upload"])
        if index_fn is None:
            raise RuntimeError("DocumentService has no indexing method (expected index_files/index/ingest/...)")

        # Call with the most likely signature first; fallback if needed.
        try:
            result = await _maybe_await(index_fn(files=files, user_id=user_id, session_id=session_id))
        except TypeError:
            # some implementations use positional args or different kw names
            result = await _maybe_await(index_fn(files, user_id, session_id))

        docs_indexed = 0
        if isinstance(result, dict):
            # try a few likely keys
            for k in ("docs_indexed", "chunks_indexed", "docs_written", "chunks_written"):
                v = result.get(k)
                if isinstance(v, int):
                    docs_indexed = v
                    break
        elif isinstance(result, int):
            docs_indexed = result

        return UploadResponse(ok=True, docs_indexed=int(docs_indexed))

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[DOCS] upload failed session_id=%s user_id=%s err=%r", session_id, user_id, e)
        raise HTTPException(status_code=500, detail="Failed to upload documents")


@router.delete("/docs/{doc_id}", response_model=DeleteResponse)
async def delete_doc(
    doc_id: str,
    doc_service: DocumentService = Depends(get_doc_service),
):
    """
    Supports deleting either:
    - a single chunk doc by its real doc_id
    - a grouped file id created by /docs (group:session:user:b64filename)
    """
    try:
        document_store = getattr(doc_service, "document_store", None)

        def _b64d(s: str) -> str:
            pad = "=" * ((4 - (len(s) % 4)) % 4)
            return base64.urlsafe_b64decode((s + pad).encode("ascii")).decode("utf-8")

        # Group delete: remove all chunks for that source_file within that session/user
        if doc_id.startswith("group:"):
            parts = doc_id.split(":", 3)
            if len(parts) != 4:
                raise HTTPException(status_code=400, detail="Invalid group id")

            _, session_id, user_id, b64name = parts
            source_file = _b64d(b64name)

            if document_store is None or not hasattr(document_store, "filter_documents") or not hasattr(document_store, "delete_documents"):
                raise RuntimeError("document_store missing filter_documents/delete_documents")

            filters = _filters_for_session(session_id=session_id, user_id=(user_id or None))
            filters["conditions"].append({"field": "meta.source_file", "operator": "==", "value": source_file})

            docs = document_store.filter_documents(filters=filters) or []
            ids = [getattr(d, "id", None) for d in docs]
            ids = [str(x) for x in ids if x]

            if ids:
                await _maybe_await(document_store.delete_documents(ids))
            return DeleteResponse(ok=True, deleted=len(ids))
        

        elif not doc_id.startswith("legacy:"):
            if document_store is None or not hasattr(document_store, "filter_documents") or not hasattr(document_store, "delete_documents"):
                raise RuntimeError("document_store missing filter_documents/delete_documents")

            # Preferred mode: doc_id is file_id
            filters = {
                "operator": "AND",
                "conditions": [
                    {"field": "meta.file_id", "operator": "==", "value": doc_id},
                ],
            }
            docs = document_store.filter_documents(filters=filters) or []
            ids = [str(getattr(d, "id", "")) for d in docs if getattr(d, "id", None)]

            if ids:
                await _maybe_await(document_store.delete_documents(ids))
            return DeleteResponse(ok=True, deleted=len(ids))

        # Single doc delete (existing behavior)
        del_fn = _pick_method(doc_service, ["delete_document", "delete", "remove_document"])
        if del_fn:
            result = await _maybe_await(del_fn(doc_id))
            deleted = int(result) if isinstance(result, int) else 1
            return DeleteResponse(ok=True, deleted=deleted)

        if document_store is None or not hasattr(document_store, "delete_documents"):
            raise RuntimeError("No delete method available (service or store)")

        await _maybe_await(document_store.delete_documents([doc_id]))
        return DeleteResponse(ok=True, deleted=1)

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[DOCS] delete failed doc_id=%s err=%r", doc_id, e)
        raise HTTPException(status_code=500, detail="Failed to delete document")


@router.post("/docs/reindex", response_model=ReindexResponse)
async def reindex_docs(
    session_id: str = Query(...),
    user_id: str = Query(...),
    doc_service: DocumentService = Depends(get_doc_service),
):
    """
    Trigger a reindex for a session/user. Exact behavior depends on your DocumentService.
    """
    try:
        reindex_fn = _pick_method(doc_service, ["reindex", "reindex_session", "reindex_documents"])
        if reindex_fn is None:
            raise RuntimeError("DocumentService has no reindex method (expected reindex/reindex_session/...)")

        try:
            await _maybe_await(reindex_fn(user_id=user_id, session_id=session_id))
        except TypeError:
            await _maybe_await(reindex_fn(user_id, session_id))

        return ReindexResponse(ok=True)

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("[DOCS] reindex failed session_id=%s user_id=%s err=%r", session_id, user_id, e)
        raise HTTPException(status_code=500, detail="Failed to reindex documents")
