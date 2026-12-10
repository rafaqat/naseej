from __future__ import annotations


class WorkerError(Exception):
    """An error the HTTP layer returns as `{"error": {"code", "message"}}`."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(status, code, message)
        self.status = status
        self.code = code
        self.message = message
