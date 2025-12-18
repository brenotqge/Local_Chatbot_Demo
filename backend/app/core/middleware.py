"""
Custom middleware used by FastAPI to log incoming HTTP requests and the
duration of each request. Having this middleware installed makes it easy
to correlate frontend calls with backend behaviour in logs.
"""

import time
import logging
from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

logger = logging.getLogger("request")

class RequestLoggingMiddleware(BaseHTTPMiddleware):
    """Middleware to log HTTP requests and their processing time."""

    async def dispatch(self, request: Request, call_next) -> Response:
        start = time.perf_counter()
        method = request.method
        path = request.url.path
        logger.info(f"[HTTP] {method} {path} - incoming request")
        response = await call_next(request)
        duration_ms = (time.perf_counter() - start) * 1000
        logger.info(
            f"[HTTP] {method} {path} - completed in {duration_ms:.1f}ms "
            f"with {response.status_code}"
        )
        return response