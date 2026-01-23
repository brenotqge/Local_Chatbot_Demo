"""
Definition of Haystack pipelines used in the backend.

Key fixes:
- Removed ExtractiveReader to avoid heavyweight dependencies and runtime downloads.
- Removed set_input/set_output usage.
- RAG pipeline expects component-scoped inputs:
  - text_embedder: {text}
  - retriever: {filters}
  - context_builder: {query, history}
"""

from haystack import Pipeline
from haystack.components.converters import MultiFileConverter
from haystack.components.preprocessors import DocumentPreprocessor
from haystack.components.writers import DocumentWriter

from haystack_integrations.components.embedders.ollama import (
    OllamaDocumentEmbedder,
    OllamaTextEmbedder,
)
from haystack_integrations.components.retrievers.qdrant import QdrantEmbeddingRetriever
from haystack_integrations.components.generators.ollama import OllamaChatGenerator
from haystack_integrations.document_stores.qdrant import QdrantDocumentStore

# NOTE: We no longer rely on a custom ContextBuilder for building the prompt.
# Instead we use Haystack's ChatPromptBuilder which can accept Jinja2-style
# templates and assemble the list of ChatMessages that the generator expects.
from haystack.components.builders import ChatPromptBuilder
from haystack.dataclasses import ChatMessage
from ..core import config

from .components import GroupDocsByFile


def build_indexing_pipeline(store: QdrantDocumentStore) -> Pipeline:
    pipeline = Pipeline()

    converter = MultiFileConverter()
    preprocessor = DocumentPreprocessor(
        split_by=config.PREPROCESSOR_SPLIT_BY,
        split_length=config.PREPROCESSOR_SPLIT_LENGTH,
        split_overlap=config.PREPROCESSOR_SPLIT_OVERLAP,
        remove_empty_lines=config.PREPROCESSOR_REMOVE_EMPTY_LINES,
    )
    embedder = OllamaDocumentEmbedder(
        model=config.EMBEDDING_MODEL,
        url=config.OLLAMA_BASE_URL,
    )
    writer = DocumentWriter(document_store=store)

    pipeline.add_component("converter", converter)
    pipeline.add_component("preprocessor", preprocessor)
    pipeline.add_component("embedder", embedder)
    pipeline.add_component("writer", writer)

    pipeline.connect("converter.documents", "preprocessor.documents")
    pipeline.connect("preprocessor.documents", "embedder.documents")
    pipeline.connect("embedder.documents", "writer.documents")

    return pipeline


def build_rag_query_pipeline(store: QdrantDocumentStore) -> Pipeline:
    """
    Build and return a RAG query pipeline that performs the following steps:

    1. Embed the incoming user query using OllamaTextEmbedder.
    2. Retrieve the top-k documents from Qdrant based on embedding similarity.
    3. Assemble a prompt using ChatPromptBuilder, which takes the query and
       retrieved documents and produces a list of ChatMessages via a Jinja2
       template.
    4. Generate a response from the chat LLM via OllamaChatGenerator.

    We deliberately avoid using the custom ContextBuilder here. The built-in
    ChatPromptBuilder is less error-prone and integrates smoothly with Haystack's
    pipeline wiring. The template defined below renders a simple system message
    with instructions, concatenates the contents of the retrieved documents,
    and finally appends the user's question. If you need to customise the
    prompting strategy you can edit the template here.
    """
    pipeline = Pipeline()

    # Component: embed the query text into a dense vector.
    text_embedder = OllamaTextEmbedder(
        model=config.EMBEDDING_MODEL,
        url=config.OLLAMA_BASE_URL,
    )

    # Component: retrieve documents based on the query embedding.
    retriever = QdrantEmbeddingRetriever(
        document_store=store,
        top_k=config.RAG_TOP_K,
    )

    group_context = GroupDocsByFile(
        max_files = 8,
        max_chunks_per_file = 12,
        max_chars_per_chunk = 2400,
        max_total_chars = 30000,
    )

    # Component: build a prompt from the query and retrieved documents.
    # We use a Jinja2 template. The `documents` variable will contain a list
    # of Haystack Document objects. Each document's content is accessed via
    # `doc.content`. The query is accessed via `query`.
    prompt_template = [
        ChatMessage.from_system(
            "You are a helpful assistant. You MUST use the provided CONTEXT when it is relevant. "
            "If the answer is not in the context, say you don't know."
        ),
        ChatMessage.from_user(
            "BEGIN CONTEXT\n"
            "{{ context }}\n"
            "END CONTEXT\n\n"
            "QUESTION: {{ query }}\n"
        ),
    ]

    prompt_builder = ChatPromptBuilder(
        template=prompt_template,
        # We require both 'query' and 'documents' variables to be provided.
        required_variables={"query", "context"},
        variables={"query", "context"},
    )

    # Component: generate a chat response based on the assembled prompt.
    generator = OllamaChatGenerator(
        model=config.GENERATION_MODEL,
        url=config.OLLAMA_BASE_URL,
    )

    # Register components in the pipeline.
    pipeline.add_component("text_embedder", text_embedder)
    pipeline.add_component("retriever", retriever)
    pipeline.add_component("group_context", group_context)
    pipeline.add_component("prompt_builder", prompt_builder)
    pipeline.add_component("generator", generator)

    # Wire the components together.
    # Pass the embedding from the text embedder to the retriever.
    pipeline.connect("text_embedder.embedding", "retriever.query_embedding")
    # Pass the retrieved documents into the prompt builder.
    pipeline.connect("retriever.documents", "group_context.documents")
    pipeline.connect("group_context.context", "prompt_builder.context")
    # Pass the prompt from the builder into the generator as messages.
    pipeline.connect("prompt_builder.prompt", "generator.messages")

    return pipeline


def build_direct_chat_pipeline() -> OllamaChatGenerator:
    return OllamaChatGenerator(
        model=config.GENERATION_MODEL,
        url=config.OLLAMA_BASE_URL,
    )
