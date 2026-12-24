from typing import Annotated

from fastapi import APIRouter, Form, HTTPException, Request, UploadFile
from pydantic import SecretStr

from .accounts import Db, User
from .contracts import Identifier, Input
from ..storage.providers import save_provider

router = APIRouter(prefix="/providers")
AUDIO = {"audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg", "audio/wav": "wav"}
MAX_AUDIO = 10 * 1024 * 1024


class ConnectionInput(Input):
    endpoint: str
    apiKey: SecretStr


@router.get("")
def connections(request: Request, user: User, db: Db):
    endpoints = request.app.state.settings.endpoints
    with db.transaction() as conn:
        rows = conn.execute("SELECT id, endpoint FROM providers WHERE userId=? ORDER BY endpoint", (user["id"],))
        return {"endpoints": endpoints, "providers": [dict(row) for row in rows if row["endpoint"] in endpoints]}


@router.post("", status_code=201)
def connect(body: ConnectionInput, request: Request, user: User, db: Db):
    settings = request.app.state.settings
    token = body.apiKey.get_secret_value().strip()
    if body.endpoint not in settings.endpoints:
        raise HTTPException(400, "Unknown provider endpoint")
    if not 1 <= len(token) <= 4096 or not token.isascii() or not token.isprintable() or " " in token:
        raise HTTPException(400, "Invalid API key")
    return save_provider(db, settings.key_file, user["id"], body.endpoint, token)


@router.delete("/{provider_id}", status_code=204)
def disconnect(provider_id: str, user: User, db: Db):
    with db.transaction(write=True) as conn:
        removed = conn.execute("DELETE FROM providers WHERE userId=? AND id=?", (user["id"], provider_id))
        if not removed.rowcount:
            raise HTTPException(404, "Connection not found")


@router.get("/{provider_id}/models")
async def models(provider_id: str, request: Request, user: User):
    return {"models": await request.app.state.compatible.models(user["id"], provider_id)}


@router.post("/{provider_id}/transcriptions")
async def transcribe(provider_id: str, request: Request, user: User, model: Annotated[Identifier, Form()], file: UploadFile):
    mime = (file.content_type or "").partition(";")[0].lower()
    if mime not in AUDIO:
        raise HTTPException(400, "Unsupported audio format")
    audio = await file.read(MAX_AUDIO + 1)
    if not audio or len(audio) > MAX_AUDIO:
        raise HTTPException(413, "Audio must be nonempty and at most 10 MiB")
    text = await request.app.state.compatible.transcribe(user["id"], provider_id, model, audio, mime, AUDIO[mime])
    return {"text": text}
