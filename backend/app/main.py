"""
Entry point for the FastAPI application.
Initialises logging, document store, pipelines, and services.
"""

import logging

from fastapi import FastAPI
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from pathlib import Path
from fastapi.middleware.cors import CORSMiddleware

from .core import config
from .core.logging import setup_logging
from .core.middleware import RequestLoggingMiddleware
from .rag.document_store import build_document_store
from .rag.pipelines import (
    build_direct_chat_pipeline,
    build_indexing_pipeline,
    build_rag_query_pipeline,
)
from .services.chat_service import ChatService
from .services.doc_service import DocumentService
from .api import routes_docs, routes_chat, routes_auth
from app.api.routes_sessions import router as sessions_router

setup_logging()
logger = logging.getLogger("startup")

app = FastAPI(
    title="Local RAG Chatbot",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten for prod
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(RequestLoggingMiddleware)

document_store = None
indexing_pipeline = None
rag_pipeline = None
direct_generator = None
doc_service = None
chat_service = None


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/")
async def root():
    return RedirectResponse(url="/ui/")


@app.on_event("startup")
async def startup_event() -> None:
    global document_store, indexing_pipeline, rag_pipeline, direct_generator
    global doc_service, chat_service

    logger.info("[STARTUP] Initialising document store and pipelines...")

    document_store = build_document_store()

    # Call builders positionally to avoid keyword/signature mismatches
    indexing_pipeline = build_indexing_pipeline(document_store)
    rag_pipeline = build_rag_query_pipeline(document_store)
    direct_generator = build_direct_chat_pipeline()

    doc_service = DocumentService(
        indexing_pipeline=indexing_pipeline,
        document_store=document_store,
    )

    chat_service = ChatService(
        rag_pipeline=rag_pipeline,
        direct_generator=direct_generator,
        document_store=document_store,
    )

    logger.info(
        "[STARTUP] Ready. generation_model=%s embedding_model=%s collection=%s",
        getattr(config, "GENERATION_MODEL", None),
        getattr(config, "EMBEDDING_MODEL", None),
        getattr(config, "QDRANT_COLLECTION", None),
    )

    # Dependency overrides (robust: don’t crash if names differ)
    doc_dep = getattr(routes_docs, "get_doc_service", None) or getattr(
        routes_docs, "get_document_service", None
    )
    if doc_dep is None:
        logger.warning(
            "[STARTUP] routes_docs has no get_doc_service/get_document_service; docs endpoints may fail."
        )
    else:
        app.dependency_overrides[doc_dep] = lambda: doc_service

    chat_dep = getattr(routes_chat, "get_chat_service", None) or getattr(
        routes_chat, "get_service", None
    )
    if chat_dep is None:
        logger.warning(
            "[STARTUP] routes_chat has no get_chat_service/get_service; chat endpoints may fail."
        )
    else:
        app.dependency_overrides[chat_dep] = lambda: chat_service

app.include_router(routes_auth.router)
app.include_router(sessions_router)
app.include_router(routes_docs.router)
app.include_router(routes_chat.router)


# Static UI for quick testing
STATIC_DIR = Path(__file__).resolve().parent / "static"
app.mount("/ui", StaticFiles(directory=str(STATIC_DIR), html=True), name="ui")
