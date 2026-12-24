import json
import mimetypes
import re
from datetime import timedelta
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Path, Request, Response
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from .accounts import Db, User
from ..config import MAX_FILES, MAX_FILE_BYTES, MAX_UPLOAD_BYTES
from .contracts import Draft, TransferInput
from ..models.attachments import IMAGE_TYPES, Attachment, Prompt
from ..storage.sqlite import (
    Database, attachment_metadata, branch_history, branch_tail, new_id, next_message_time,
    owned_branch, public_message, timestamp,
)

router = APIRouter()


async def read_draft(request: Request) -> tuple[Draft, dict[int, Attachment]]:
    async with request.form(max_files=MAX_FILES, max_fields=1) as form:
        metadata = form.getlist("message")
        if len(metadata) != 1 or not isinstance(metadata[0], str):
            raise HTTPException(400, "Missing message metadata")
        try:
            draft = Draft.model_validate_json(metadata[0])
        except ValidationError as error:
            raise HTTPException(400, "Invalid message metadata") from error

        files = {}
        total_bytes = 0
        for key, file in form.multi_items():
            if key == "message":
                continue
            if not isinstance(file, UploadFile) or not re.fullmatch(r"file:(0|[1-9][0-9]{0,15})", key):
                raise HTTPException(400, "Invalid attachment")
            file_id = int(key[5:])
            if file_id in files or file_id > 9_007_199_254_740_991:
                raise HTTPException(400, "Invalid attachment ID")
            data = await file.read(MAX_FILE_BYTES + 1)
            total_bytes += len(data)
            if len(data) > MAX_FILE_BYTES or total_bytes > MAX_UPLOAD_BYTES:
                raise HTTPException(413, "Attachment limit is 5 MiB per file and 20 MiB per message")
            name = (file.filename or "attachment")[:255]
            mime_type = (file.content_type or "").split(";", 1)[0].strip().lower()
            if mime_type in {"", "application/octet-stream"}:
                mime_type = mimetypes.guess_type(name)[0] or "application/octet-stream"
            files[file_id] = Attachment(file_id, name, mime_type, data)

    if len(set(draft.includedAttachmentIds)) != len(draft.includedAttachmentIds):
        raise HTTPException(400, "Duplicate attachment in request context")
    if not set(draft.includedAttachmentIds) <= files.keys():
        raise HTTPException(400, "Unknown attachment in request context")
    if not draft.content and not draft.includedAttachmentIds:
        raise HTTPException(400, "Message is empty")
    return draft, files


def selected_files(connection, message_id: str, attachment_ids: list[int]):
    if len(set(attachment_ids)) != len(attachment_ids):
        raise HTTPException(400, "Duplicate attachment in history selection")
    files = []
    for attachment_id in attachment_ids:
        row = connection.execute("""
            SELECT id, name, type, data FROM attachments WHERE messageId = ? AND id = ?
        """, (message_id, attachment_id)).fetchone()
        if row is None:
            raise HTTPException(400, "Invalid attachment in history selection")
        files.append(Attachment(**dict(row)))
    return files


def prepare_prompt(db: Database, user_id: str, branch_id: str, draft: Draft, files, max_chars: int):
    chosen = {entry.messageId: entry for entry in draft.history}
    if len(chosen) != len(draft.history):
        raise HTTPException(400, "Duplicate message in history selection")
    prompt = Prompt(max_chars, compatible=draft.providerId is not None)
    ordered_context = []
    with db.transaction() as connection:
        branch = owned_branch(connection, branch_id, user_id)
        history = branch_history(connection, branch)
        if not chosen.keys() <= {message["id"] for message in history}:
            raise HTTPException(400, "Message is outside the branch history")
        tail = branch_tail(connection, branch_id)
        for message in history:
            entry = chosen.get(message["id"])
            if entry is None:
                continue
            prompt.append(message["role"], message["content"], selected_files(connection, message["id"], entry.attachmentIds))
            ordered_context.append(entry.model_dump())

    prompt.append("user", draft.content, [files[file_id] for file_id in draft.includedAttachmentIds])
    return prompt.messages, ordered_context, tail["id"] if tail else None


def persist_reply(
    db: Database, user_id: str, branch_id: str, draft: Draft, files, content: str, context, previous_tail: str | None,
):
    with db.workspace_change(user_id) as connection:
        owned_branch(connection, branch_id, user_id)
        tail = branch_tail(connection, branch_id)
        if (tail["id"] if tail else None) != previous_tail:
            raise HTTPException(409, "The branch changed during generation. Check the latest messages and try again.")
        sent_at = next_message_time(tail)
        message_id, reply_id = new_id(), new_id()
        message = {
            "id": message_id, "branchId": branch_id, "role": "user", "content": draft.content,
            "createdAt": timestamp(sent_at), "model": draft.model, "originId": message_id,
        }
        context = [*context, {"messageId": message_id, "attachmentIds": draft.includedAttachmentIds}]
        connection.execute("""
            INSERT INTO messages (id, branchId, role, content, createdAt, model, originId, requestContext)
            VALUES (:id, :branchId, :role, :content, :createdAt, :model, :originId, :requestContext)
        """, {**message, "requestContext": json.dumps(context)})
        connection.executemany("INSERT INTO attachments (messageId, id, name, type, data) VALUES (?, ?, ?, ?, ?)", [
            (message_id, file.id, file.name, file.type, file.data) for file in files.values()
        ])
        connection.execute("""
            INSERT INTO messages (id, branchId, role, content, createdAt, model, originId)
            VALUES (?, ?, 'assistant', ?, ?, ?, ?)
        """, (reply_id, branch_id, content, timestamp(sent_at + timedelta(milliseconds=1)), draft.model, reply_id))
        metadata = [{
            "id": file.id, "name": file.name, "type": file.type, "path": f"messages/{message_id}/attachments/{file.id}",
        } for file in sorted(files.values(), key=lambda file: file.id)]
        return {**message, "requestContext": context, "attachments": metadata}


@router.get("/branches/{branch_id}/messages")
def get_messages(branch_id: str, user: User, db: Db):
    with db.transaction() as connection:
        history = branch_history(connection, owned_branch(connection, branch_id, user["id"]))
        metadata = attachment_metadata(connection, user["id"], {row["branchId"] for row in history})
        return [public_message(row, metadata[row["id"]]) for row in history]


@router.post("/branches/{branch_id}/messages", status_code=201)
async def send_message(branch_id: str, request: Request, user: User, db: Db):
    draft, files = await read_draft(request)
    prompt, context, tail = await run_in_threadpool(
        prepare_prompt, db, user["id"], branch_id, draft, files, request.app.state.settings.max_context_chars,
    )
    if draft.providerId is not None:
        content = await request.app.state.compatible.chat(user["id"], draft.providerId, draft.model, prompt)
    else:
        content = await request.app.state.ollama.chat(draft.model, prompt, draft.thinking)
    return await run_in_threadpool(persist_reply, db, user["id"], branch_id, draft, files, content, context, tail)


@router.get("/messages/{message_id}/attachments/{attachment_id}")
def download_attachment(
    message_id: str, attachment_id: Annotated[int, Path(ge=0, le=9_007_199_254_740_991)], user: User, db: Db,
):
    with db.transaction() as connection:
        branch = connection.execute("SELECT branchId FROM messages WHERE id = ?", (message_id,)).fetchone()
        if branch is None:
            raise HTTPException(404, "Message not found")
        owned_branch(connection, branch["branchId"], user["id"])
        file = connection.execute("SELECT * FROM attachments WHERE messageId = ? AND id = ?", (
            message_id, attachment_id,
        )).fetchone()
    if file is None:
        raise HTTPException(404, "Attachment not found")
    return Response(
        file["data"], media_type=file["type"] if file["type"] in IMAGE_TYPES else "application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(file['name'], safe='')}",
            "X-Content-Type-Options": "nosniff",
        },
    )


def copy_messages(connection, history, target_id, target_history, selected):
    seen = {message["originId"] for message in target_history}
    messages, transfers = [], []
    start = next_message_time(branch_tail(connection, target_id))
    for message in history:
        if message["id"] not in selected or message["originId"] in seen:
            continue
        seen.add(message["originId"])
        result = {
            **dict(message), "id": new_id(), "branchId": target_id,
            "createdAt": timestamp(start + timedelta(milliseconds=len(messages))),
        }
        del result["requestContext"]
        connection.execute("""
            INSERT INTO messages (id, branchId, role, content, createdAt, model, originId)
            VALUES (:id, :branchId, :role, :content, :createdAt, :model, :originId)
        """, result)
        connection.execute("""
            INSERT INTO attachments (messageId, id, name, type, data)
            SELECT ?, id, name, type, data FROM attachments WHERE messageId = ?
        """, (result["id"], message["id"]))
        original = connection.execute("SELECT id FROM messages WHERE id = ?", (message["originId"],)).fetchone()
        transfer = {
            "id": new_id(), "sourceMessageId": original["id"] if original else message["id"],
            "resultMessageId": result["id"],
        }
        connection.execute("""
            INSERT INTO transfers (id, sourceMessageId, resultMessageId) VALUES (:id, :sourceMessageId, :resultMessageId)
        """, transfer)
        messages.append(result)
        transfers.append(transfer)
    return messages, transfers


@router.post("/transfers", status_code=201)
def transfer(body: TransferInput, user: User, db: Db, response: Response):
    if body.sourceBranchId == body.targetBranchId:
        raise HTTPException(400, "Choose a different destination branch")
    with db.workspace_change(user["id"]) as connection:
        source = owned_branch(connection, body.sourceBranchId, user["id"])
        target = owned_branch(connection, body.targetBranchId, user["id"])
        history = branch_history(connection, source)
        selected = set(body.messageIds)
        if not selected <= {row["id"] for row in history}:
            raise HTTPException(400, "Message is outside the source history")
        copied, transfers = copy_messages(connection, history, target["id"], branch_history(connection, target), selected)
        metadata = attachment_metadata(connection, user["id"], {target["id"]})
        if not copied:
            response.status_code = 200
        return {
            "messages": [public_message(row, metadata[row["id"]]) for row in copied],
            "transfers": transfers,
        }
