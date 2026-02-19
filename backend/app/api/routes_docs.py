from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel
from sqlmodel import Session, select

from app.auth.deps import get_current_user
from app.models.db_models import User

from app.core.logging import get_logger
from app.services.doc_service import DocumentService
from app.db.session import get_db_session
from app.models.db_models import FileRecord, IngestionEvent, utcnow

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
    status: Optional[str] = None  # indexed/indexing/failed/deleted/uploaded


class UploadResponse(BaseModel):
    ok: bool = True
    docs_indexed: int = 0


class DeleteResponse(BaseModel):
    ok: bool = True
    deleted: int = 0


class ReindexResponse(BaseModel):
    ok: bool = True


def _filters_for_session(session_id: str, user_id: str) -> Dict[str, Any]:
    return {
        "operator": "AND",
        "conditions": [
            {"field": "meta.session_id", "operator": "==", "value": session_id},
            {"field": "meta.user_id", "operator": "==", "value": user_id},
        ],
    }


def _filters_for_user(user_id: str) -> Dict[str, Any]:
    return {
        "operator": "AND",
        "conditions": [{"field": "meta.user_id", "operator": "==", "value": user_id}],
    }


@router.get("/docs", response_model=List[DocItem])
async def list_docs(
    session_id: str = Query(...),
    scope: str = Query("user", pattern="^(session|user)$"),
    doc_service: DocumentService = Depends(get_doc_service),
    db: Session = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    """
    behavior:
    - Prefer DB as source-of-truth (one item per uploaded file)
    - Fallback to Qdrant grouping if DB is empty (legacy sessions)
    """
    try:
        # ---- 1) DB-first listing ----
        q = select(FileRecord).where(FileRecord.user_id == current_user.id)

        if scope == "session":
            q = q.where(FileRecord.session_id == session_id)

        # don't show deleted files in the UI library by default
        q = q.where(FileRecord.status != "deleted")

        q = q.order_by(FileRecord.created_at.desc())
        rows = db.exec(q).all()

        if rows:
            return [
                DocItem(
                    id=r.file_id,           # stable id: file_id
                    name=r.file_name,
                    session_id=r.session_id,
                    user_id=r.user_id,
                    status=r.status,
                )
                for r in rows
            ]

        # ---- 2) Fallback: legacy mode based on Qdrant ----
        document_store = getattr(doc_service, "document_store", None)
        if document_store is None or not hasattr(document_store, "filter_documents"):
            return []

        if scope == "session":
            filters = _filters_for_session(session_id=session_id, user_id=current_user.id)
        else:
            filters = _filters_for_user(user_id=current_user.id)

        try:
            docs = document_store.filter_documents(filters=filters) or []
        except TypeError:
            # some versions accept positional
            docs = document_store.filter_documents(filters) or []

        docs = docs[:2000]

        groups: Dict[str, List[Any]] = {}
        for d in docs:
            meta = getattr(d, "meta", None) or {}
            fid = meta.get("file_id")
            # legacy key if file_id missing
            key = str(fid) if fid else f"legacy:{meta.get('source_file') or meta.get('name') or 'document'}"
            groups.setdefault(key, []).append(d)

        items: List[DocItem] = []
        for key, chunk_docs in sorted(groups.items(), key=lambda x: x[0].lower()):
            sample_meta = getattr(chunk_docs[0], "meta", None) or {}
            file_name = sample_meta.get("file_name") or sample_meta.get("source_file") or key
            file_id = sample_meta.get("file_id")
            returned_id = str(file_id) if file_id else str(key)

            items.append(
                DocItem(
                    id=returned_id,
                    name=str(file_name),
                    session_id=sample_meta.get("session_id") or session_id,
                    user_id=sample_meta.get("user_id") or current_user.id,
                    status="indexed",  # best guess for legacy
                )
            )

        return items

    except HTTPException:
        raise
    except Exception as e:
        logger.exception(
            "[DOCS] list_docs failed session_id=%s user_id=%s err=%r",
            session_id,
            current_user.id,
            e,
        )
        raise HTTPException(status_code=500, detail="Failed to list documents")


@router.post("/docs/upload", response_model=UploadResponse)
async def upload_docs(
    session_id: str = Query(...),
    files: List[UploadFile] = File(...),
    doc_service: DocumentService = Depends(get_doc_service),
    db: Session = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    """
    Multipart upload endpoint expected by frontend:
      - field name: files
      - query params: session_id
    """
    try:
        if not files:
            raise HTTPException(status_code=400, detail="No files provided")

        # IMPORTANT: user_id comes from token
        result = await doc_service.index_files(
            files=files,
            user_id=current_user.id,
            session_id=session_id,
            db=db,
        )

        docs_indexed = 0
        if isinstance(result, dict):
            v = result.get("docs_written")
            if isinstance(v, int):
                docs_indexed = v

        return UploadResponse(ok=True, docs_indexed=int(docs_indexed))

    except HTTPException:
        raise
    except Exception as e:
        logger.exception(
            "[DOCS] upload failed session_id=%s user_id=%s err=%r",
            session_id,
            current_user.id,
            e,
        )
        raise HTTPException(status_code=500, detail="Failed to upload documents")


@router.delete("/docs/{doc_id}", response_model=DeleteResponse)
async def delete_doc(
    doc_id: str,
    # keep session_id optional; can help diagnostics but not required for delete
    session_id: Optional[str] = Query(None),
    doc_service: DocumentService = Depends(get_doc_service),
    db: Session = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    """
    Supports deleting:
    - If doc_id is a file_id: delete all chunks with meta.file_id == doc_id
    - Otherwise: delete a single chunk doc by its real doc id (legacy)
    """
    try:
        document_store = getattr(doc_service, "document_store", None)
        if (
            document_store is None
            or not hasattr(document_store, "filter_documents")
            or not hasattr(document_store, "delete_documents")
        ):
            raise RuntimeError("document_store missing filter_documents/delete_documents")

        # Preferred: doc_id == file_id; only allow delete if it belongs to current user
        rec = db.exec(
            select(FileRecord).where(
                FileRecord.file_id == doc_id,
                FileRecord.user_id == current_user.id,
            )
        ).first()

        deleted = 0

        # If we have a DB record for that file_id, delete all qdrant chunks by meta.file_id
        if rec:
            filters = {
                "operator": "AND",
                "conditions": [
                    {"field": "meta.file_id", "operator": "==", "value": doc_id},
                    {"field": "meta.user_id", "operator": "==", "value": current_user.id},
                ],
            }

            try:
                docs = document_store.filter_documents(filters=filters) or []
            except TypeError:
                docs = document_store.filter_documents(filters) or []

            ids = [str(getattr(d, "id", "")) for d in docs if getattr(d, "id", None)]
            if ids:
                # IMPORTANT: positional call (your haystack version rejects ids= kwarg)
                document_store.delete_documents(ids)
                deleted = len(ids)

            # Mark deleted in DB even if ids==0 (idempotent)
            try:
                rec.status = "deleted"
                rec.updated_at = utcnow()
                db.add(rec)
                db.add(
                    IngestionEvent(
                        file_id=rec.file_id,
                        user_id=rec.user_id,
                        session_id=rec.session_id,
                        event_type="deleted",
                        message="deleted by user",
                        created_at=utcnow(),
                    )
                )
                db.commit()
            except Exception as e:
                db.rollback()
                logger.exception("[DOCS][DB] failed to mark deleted file_id=%s err=%r", doc_id, e)

            return DeleteResponse(ok=True, deleted=deleted)

        # Legacy: treat doc_id as a single chunk id (no DB record)
        # We *attempt* delete; cannot reliably enforce ownership without DB mapping.
        document_store.delete_documents([doc_id])
        return DeleteResponse(ok=True, deleted=1)

    except HTTPException:
        raise
    except Exception as e:
        logger.exception(
            "[DOCS] delete failed doc_id=%s user_id=%s session_id=%s err=%r",
            doc_id,
            current_user.id,
            session_id,
            e,
        )
        raise HTTPException(status_code=500, detail="Failed to delete document")


@router.post("/docs/reindex", response_model=ReindexResponse)
async def reindex_docs(
    session_id: str = Query(...),
    doc_service: DocumentService = Depends(get_doc_service),
    current_user: User = Depends(get_current_user),
):
    """
    Trigger a reindex for a session/user.
    Current DocumentService.reindex_documents is a no-op, so this remains a no-op.
    """
    try:
        doc_service.reindex_documents(user_id=current_user.id, session_id=session_id)
        return ReindexResponse(ok=True)
    except HTTPException:
        raise
    except Exception as e:
        logger.exception(
            "[DOCS] reindex failed session_id=%s user_id=%s err=%r",
            session_id,
            current_user.id,
            e,
        )
        raise HTTPException(status_code=500, detail="Failed to reindex documents")
