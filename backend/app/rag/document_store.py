"""
Factory for creating and configuring the Qdrant document store. The document
store is used both for writing new documents during indexing and reading
documents during retrieval. It is configured from the central config.
"""

import logging
from haystack_integrations.document_stores.qdrant import QdrantDocumentStore
from ..core import config

logger = logging.getLogger("document_store")

def build_document_store() -> QdrantDocumentStore:
    """Initialise and return a QdrantDocumentStore.

    The store is configured not to recreate the index on each startup, so it
    will persist data between restarts. If the collection does not exist
    Qdrant will create it with the given embedding dimension.
    """
    logger.info(
        f"[QDRANT] Connecting to {config.QDRANT_HOST}:{config.QDRANT_PORT}, "
        f"collection={config.QDRANT_COLLECTION}"
    )
    store = QdrantDocumentStore(
        host=config.QDRANT_HOST,
        port=config.QDRANT_PORT,
        index=config.QDRANT_COLLECTION,
        embedding_dim=config.EMBEDDING_DIM,
        recreate_index=False,
    )
    logger.info(
        f"[QDRANT] Collection ready: {config.QDRANT_COLLECTION} "
        f"(embedding_dim={config.EMBEDDING_DIM})"
    )
    return store