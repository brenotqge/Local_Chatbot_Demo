"""
Central configuration for the RAG backend. Values can be overridden by
environment variables or an `.env` file. Adjust these settings to change
models, endpoints, or other behaviours without touching the rest of the code.
"""

import os

# === Ollama ===
OLLAMA_BASE_URL: str = os.getenv("OLLAMA_BASE_URL", "http://ollama:11434")
GENERATION_MODEL: str = os.getenv("GENERATION_MODEL", "llama3.2:3b")
EMBEDDING_MODEL: str = os.getenv("EMBEDDING_MODEL", "embeddinggemma:300m")

# === Qdrant ===
QDRANT_HOST: str = os.getenv("QDRANT_HOST", "qdrant")
QDRANT_PORT: int = int(os.getenv("QDRANT_PORT", "6333"))
QDRANT_COLLECTION: str = os.getenv("QDRANT_COLLECTION", "documents")

# The dimensionality of the embedding vectors. This should correspond to
# the embedding model used (embeddinggemma:300m). If you change models, you
# may need to adjust this value. Haystack does not currently detect this
# automatically, so providing a default is safest.
EMBEDDING_DIM: int = int(os.getenv("EMBEDDING_DIM", "768"))

# === RAG behaviour ===
# How many documents to retrieve from Qdrant for each query.
RAG_TOP_K: int = int(os.getenv("RAG_TOP_K", "5"))

# === Preprocessor options ===
# The DocumentPreprocessor will split documents into chunks of this length.
PREPROCESSOR_SPLIT_LENGTH: int = int(os.getenv("PREPROCESSOR_SPLIT_LENGTH", "200"))
# Overlap between chunks; helps preserve context across splits.
PREPROCESSOR_SPLIT_OVERLAP: int = int(os.getenv("PREPROCESSOR_SPLIT_OVERLAP", "30"))
# How to split (word, sentence, etc.). "word" works well for most languages.
PREPROCESSOR_SPLIT_BY: str = os.getenv("PREPROCESSOR_SPLIT_BY", "word")
# Remove empty lines from documents prior to splitting.
PREPROCESSOR_REMOVE_EMPTY_LINES: bool = os.getenv(
    "PREPROCESSOR_REMOVE_EMPTY_LINES", "true"
).lower() == "true"

# === Hardware configuration ===
# `DEVICE` determines whether components that support hardware acceleration
# should run on CPU or GPU. Most Ollama components ignore this setting
# because they delegate inference to the Ollama runtime, but if you switch
# to an alternative embedder or generator that supports explicit devices,
# this value can be used. The default is "cpu". To enable GPU, set
# DEVICE=cuda and uncomment the corresponding lines in pipelines.py.
DEVICE: str = os.getenv("DEVICE", "cpu")

# === Database ===
DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./data/app.db")
DB_ECHO: bool = os.getenv("DB_ECHO", "false").lower() == "true"

# === Auth ===
JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "dev_change_me")
JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "10080"))  # 7 days