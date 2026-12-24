from fastapi import HTTPException
from starlette.datastructures import Headers
from starlette.responses import JSONResponse

from ..config import MAX_REQUEST_BYTES


class RequestLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        length = Headers(scope=scope).get("content-length")
        if length is not None and length.isdecimal() and int(length) > MAX_REQUEST_BYTES:
            await JSONResponse({"message": "Request is too large"}, status_code=413)(scope, receive, send)
            return
        total = 0

        async def limited_receive():
            nonlocal total
            message = await receive()
            total += len(message.get("body", b""))
            if total > MAX_REQUEST_BYTES:
                raise HTTPException(413, "Request is too large")
            return message

        await self.app(scope, limited_receive, send)
