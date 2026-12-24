import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from .accounts import COOKIE, session_user

router = APIRouter()


def workspace_version(database, token):
    with database.transaction() as connection:
        user = session_user(connection, token)
        return user["workspaceVersion"] if user else None


@router.websocket("/events")
async def events(socket: WebSocket):
    state = socket.app.state
    origin = socket.headers.get("origin")
    token = socket.cookies.get(COOKIE, "")
    if origin is not None and origin not in state.settings.allowed_origins:
        await socket.close(code=1008)
        return
    version = await run_in_threadpool(workspace_version, state.database, token)
    if version is None:
        await socket.close(code=1008)
        return

    await socket.accept()
    try:
        while True:
            try:
                await asyncio.wait_for(socket.receive_text(), timeout=1)
            except TimeoutError:
                current = await run_in_threadpool(workspace_version, state.database, token)
                if current is None:
                    await socket.close(code=1008)
                    return
                if current != version:
                    version = current
                    await socket.send_json({"type": "workspace.changed"})
            else:
                await socket.close(code=1008)
                return
    except WebSocketDisconnect:
        pass
