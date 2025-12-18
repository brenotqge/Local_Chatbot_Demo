# Local RAG Chatbot – Frontend

This directory contains a production‑ready frontend for a local
retrieval‑augmented chatbot inspired by ChatGPT. It is built with
**React**, **TypeScript** and **TailwindCSS**, using **Vite** as the
build tool. The UI prioritizes clarity and usability, supporting
multiple conversations, optional document‑based RAG and streaming
responses. All parameters controlling retrieval and generation (e.g.
temperature, top‑k, chunking) remain on the backend – the frontend only
toggles RAG on/off and uploads documents.

## Prerequisites

Ensure you have Node.js (v16 or later) and npm installed. The backend
API should be running locally (see the project root `README.md` for
details on starting the backend via Docker Compose).

## Getting started

Install dependencies:

```bash
cd frontend
npm install
```

During development, start the Vite dev server:

```bash
npm run dev
```

This will launch the application at `http://localhost:5173` and proxy
requests to the backend API. When you're ready to build for
production, run:

```bash
npm run build
```

## Environment variables

The frontend reads the following environment variables via Vite:

| Variable            | Description                                                     | Default                  |
|---------------------|-----------------------------------------------------------------|--------------------------|
| `VITE_API_BASE_URL` | Base URL for API calls. Should point to your backend service.   | `http://localhost:8000` |

Create a `.env` file in the `frontend` directory to override these
values. For example:

```
VITE_API_BASE_URL=http://localhost:8000
```

## Features

* **Multi‑conversation chat:** Start new chats, rename, delete and
  search conversations. Conversations and their history persist in
  `localStorage` so you can continue where you left off.
* **RAG toggle:** Enable or disable retrieval for each conversation. The
  toggle is per‑conversation and affects subsequent messages. The
  frontend does not expose any other RAG or generation parameters –
  those remain in the backend.
* **Document upload:** Upload PDF, TXT, Markdown or DOCX files to the
  current conversation. The documents drawer lists uploaded files,
  shows their status (pending/indexed/failed), allows deleting files
  and triggers a reindex of all documents.
* **Streaming responses:** The chat uses server‑sent events (SSE) to
  stream assistant responses token by token. If the backend does not
  support streaming, it gracefully falls back to a normal request.
* **Markdown rendering:** Assistant messages support Markdown, including
  code blocks with copy‑to‑clipboard buttons. Sources returned by the
  backend are displayed beneath assistant messages without additional
  sorting or filtering.
* **Backend health indicator:** The header shows whether the API is
  reachable. Input controls are disabled if the backend goes offline.
* **Toast notifications:** Short notifications inform you of upload
  success/failure, errors and other events.

## Limitations

This frontend deliberately avoids implementing logic that belongs to the
backend. It does not:

* Expose generation parameters such as temperature, top‑p or max
  tokens.
* Control how documents are chunked, embedded or retrieved.
* Rerank or filter retrieved documents beyond displaying what the
  backend returns.

These responsibilities are handled entirely by the backend. To modify
RAG behaviour, adjust the backend configuration or pipelines.

## Running in production

To serve the frontend in production, build it and host the static
assets with any static file server. For example, using Node.js:

```bash
npm run build
npx serve dist
```

Ensure `VITE_API_BASE_URL` is set to the correct backend URL at build
time. Alternatively, you can integrate the built assets into a single
container with your backend.
