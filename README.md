# Local Chatbot Demo (RAG) — FastAPI + Haystack + Qdrant + Ollama (Docker)

This repository is a **portfolio/demo project** for a **local chatbot with Retrieval-Augmented Generation (RAG)** running entirely on your machine.

It is configured to run **CPU-first with small Ollama models**, so it can run on most laptops/desktops. The system is implemented in a **modular way**, making it easy to **swap generation/embedding models** and later **move to GPU** (primarily by updating the Ollama container configuration).

---

## Stack

- **Backend**: FastAPI + Haystack (RAG pipelines)
- **LLM + Embeddings**: Ollama
- **Vector DB**: Qdrant
- **Deployment**: Docker Compose

Services in `docker-compose.yml`:
- `ollama` on `http://localhost:11434`
- `qdrant` on `http://localhost:6333`
- `rag_api` on `http://localhost:8000`

---

## How RAG works here (high-level)

1. **Upload docs** → backend converts + splits into chunks → generates embeddings via Ollama → stores vectors in Qdrant.
2. **Ask a question** → backend embeds your query → retrieves relevant chunks from Qdrant → builds a context prompt → generates an answer via Ollama.

---

## Prerequisites

- **Docker** and **Docker Compose**
  - Docker Desktop (Windows/macOS) or Docker Engine (Linux)
- Recommended: **8GB+ RAM** (CPU inference)

---

## Quickstart (Docker)

### 1) Clone
```bash
git clone https://github.com/<YOUR_USER>/<YOUR_REPO>.git
cd <YOUR_REPO>
2) Configure .env
This project uses a root .env file read by Docker Compose.

Create (or edit) .env:

env
Copiar código
GENERATION_MODEL=llama3.2:3b
EMBEDDING_MODEL=embeddinggemma:300m
OLLAMA_BASE_URL=http://ollama:11434
QDRANT_HOST=qdrant
QDRANT_PORT=6333
QDRANT_COLLECTION=documents
Important:

Do not commit .env (it should be in .gitignore).

3) Start
bash
Copiar código
docker compose up --build
The custom Ollama image will automatically pull the required models using:
OLLAMA_REQUIRED_MODELS=<GENERATION_MODEL>,<EMBEDDING_MODEL>

4) Open the backend
Health check: http://localhost:8000/health

Swagger API docs: http://localhost:8000/docs

Static UI (if enabled): http://localhost:8000/ui/

Changing models
This project is model-agnostic: you can change models by editing .env and restarting.

Change generation model
Update:

env
Copiar código
GENERATION_MODEL=<your-chat-model>
Examples:

llama3.2:3b (default, CPU-friendly)

llama3.1:8b (heavier, better quality, recommended with GPU)

Change embedding model
Update:

env
Copiar código
EMBEDDING_MODEL=<your-embedding-model>
Example:

embeddinggemma:300m (default, CPU-friendly)

Apply changes
bash
Copiar código
docker compose up --build
Important: re-index when changing the embedding model
If you change EMBEDDING_MODEL, your stored vectors no longer match the new embedding space. You should re-index your documents.

Fastest dev reset:

bash
Copiar código
docker compose down -v
docker compose up --build
Then upload your documents again.

Chunking settings (CPU performance)
On CPU, slow responses/timeouts are usually caused by large prompts. Chunking strongly affects prompt size.

Recommended CPU chunking (you can set these in docker-compose.yml under rag_api.environment):

yaml
Copiar código
- PREPROCESSOR_SPLIT_LENGTH=200
- PREPROCESSOR_SPLIT_OVERLAP=30
- PREPROCESSOR_SPLIT_BY=word
After changing chunking, re-upload documents (existing vectors were created using the previous chunking settings).

GPU support (later upgrade)
GPU acceleration mainly applies to the Ollama container. The backend usually does not need major changes.

1) Host requirements
NVIDIA GPU + drivers installed

NVIDIA Container Toolkit installed (Linux) or Docker Desktop GPU support (Windows/WSL2, if available)

2) Enable GPU for Ollama in Docker Compose
Add GPU configuration to the ollama service in docker-compose.yml. One of these patterns will work depending on your Docker/Compose version:

Option A (Compose device reservations)

yaml
Copiar código
services:
  ollama:
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: all
              capabilities: [gpu]
Option B (device requests)

yaml
Copiar código
services:
  ollama:
    device_requests:
      - driver: nvidia
        count: all
        capabilities: ["gpu"]
3) Switch to larger models (optional)
Once GPU is enabled, you can increase model size:

env
Copiar código
GENERATION_MODEL=llama3.1:8b
EMBEDDING_MODEL=embeddinggemma:300m
Then restart:

bash
Copiar código
docker compose up --build
Troubleshooting
RAG is slow or times out during generation
Common causes:

chunks are too large

too many retrieved chunks are injected into the prompt (RAG_TOP_K)

Fixes:

reduce chunk size (PREPROCESSOR_SPLIT_LENGTH)

reduce retrieval count:

in docker-compose.yml you currently have RAG_TOP_K=5 under rag_api

try RAG_TOP_K=2 or 3 for CPU

Documents upload but answers ignore them
Check:

Qdrant is healthy (http://localhost:6333)

indexing logs show documents were written

you are chatting under the same session/user context used during upload (depending on the UI)

Repo hygiene / security
Do not commit:

.env / *.env

certificates or keys (certs/, *.pem, *.crt, *.key)

runtime volumes/data directories (qdrant_storage/, uploads/, etc.)

node artifacts (node_modules/, dist/, .vite/)