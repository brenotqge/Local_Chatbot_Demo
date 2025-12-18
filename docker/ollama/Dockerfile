FROM ollama/ollama:latest

# Copy entrypoint script into the image.
COPY ollama-entrypoint.sh /usr/local/bin/ollama-entrypoint.sh
RUN chmod +x /usr/local/bin/ollama-entrypoint.sh

# Use the custom entrypoint to ensure models are pulled at runtime.
ENTRYPOINT ["/usr/local/bin/ollama-entrypoint.sh"]