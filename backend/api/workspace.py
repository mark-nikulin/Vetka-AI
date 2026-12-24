from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, Response

from .accounts import Db, User
from .contracts import BranchInput, Title
from ..storage.sqlite import branch_history, new_id, owned_branch, owned_chat, timestamp, transfers_for, workspace

router = APIRouter()


@router.get("/workspace")
def get_workspace(user: User, db: Db):
    with db.transaction() as connection:
        return {"userId": user["id"], **workspace(connection, user["id"])}


@router.get("/chats")
def list_chats(
    user: User, db: Db, q: str = "", activity: Literal["all", "active", "empty"] = "all",
    page: Annotated[int, Query(ge=1, le=9_007_199_254_740_991)] = 1,
    pageSize: Annotated[int, Query(ge=1, le=100)] = 20,
):
    query = q.strip().casefold()
    with db.transaction() as connection:
        rows = connection.execute("""
            SELECT c.*, EXISTS (
                SELECT 1 FROM branches b JOIN messages m ON m.branchId = b.id WHERE b.chatId = c.id
            ) AS active FROM chats c WHERE c.userId = ? ORDER BY c.createdAt DESC, c.id
        """, (user["id"],))
        items = []
        for row in rows:
            if query not in row["title"].casefold() or (activity != "all" and bool(row["active"]) != (activity == "active")):
                continue
            chat = dict(row)
            del chat["active"]
            items.append(chat)
    offset = (page - 1) * pageSize
    return {"items": items[offset:offset + pageSize], "page": page, "pageSize": pageSize, "total": len(items)}


@router.get("/chats/{chat_id}")
def get_chat(chat_id: str, user: User, db: Db):
    with db.transaction() as connection:
        return dict(owned_chat(connection, chat_id, user["id"]))


@router.post("/chats", status_code=201)
def create_chat(body: Title, user: User, db: Db):
    chat = {"id": new_id(), "userId": user["id"], "title": body.title, "createdAt": timestamp()}
    branch = {
        "id": new_id(), "chatId": chat["id"], "parentBranchId": None, "forkMessageId": None, "title": "Основная",
    }
    with db.workspace_change(user["id"]) as connection:
        connection.execute("INSERT INTO chats VALUES (:id, :userId, :title, :createdAt)", chat)
        connection.execute("INSERT INTO branches VALUES (:id, :chatId, :parentBranchId, :forkMessageId, :title)", branch)
    return {"chat": chat, "branch": branch}


@router.patch("/chats/{chat_id}")
def rename_chat(chat_id: str, body: Title, user: User, db: Db):
    with db.workspace_change(user["id"]) as connection:
        chat = owned_chat(connection, chat_id, user["id"])
        connection.execute("UPDATE chats SET title = ? WHERE id = ?", (body.title, chat_id))
        return {**dict(chat), "title": body.title}


@router.delete("/chats/{chat_id}", status_code=204)
def delete_chat(chat_id: str, user: User, db: Db):
    with db.workspace_change(user["id"]) as connection:
        owned_chat(connection, chat_id, user["id"])
        connection.execute("DELETE FROM chats WHERE id = ?", (chat_id,))
    return Response(status_code=204)


@router.get("/chats/{chat_id}/branches")
def list_branches(chat_id: str, user: User, db: Db):
    with db.transaction() as connection:
        owned_chat(connection, chat_id, user["id"])
        return [dict(row) for row in connection.execute(
            "SELECT * FROM branches WHERE chatId = ? ORDER BY rowid", (chat_id,)
        )]


@router.post("/chats/{chat_id}/branches", status_code=201)
def fork_branch(chat_id: str, body: BranchInput, user: User, db: Db):
    with db.workspace_change(user["id"]) as connection:
        owned_chat(connection, chat_id, user["id"])
        parent = owned_branch(connection, body.parentBranchId, user["id"])
        if parent["chatId"] != chat_id:
            raise HTTPException(400, "Parent branch belongs to another chat")
        if not any(row["id"] == body.forkMessageId for row in branch_history(connection, parent)):
            raise HTTPException(404, "Fork message not found in the parent history")
        branch = {"id": new_id(), "chatId": chat_id, **body.model_dump()}
        connection.execute("INSERT INTO branches VALUES (:id, :chatId, :parentBranchId, :forkMessageId, :title)", branch)
        return branch


@router.patch("/branches/{branch_id}")
def rename_branch(branch_id: str, body: Title, user: User, db: Db):
    with db.workspace_change(user["id"]) as connection:
        branch = owned_branch(connection, branch_id, user["id"])
        connection.execute("UPDATE branches SET title = ? WHERE id = ?", (body.title, branch_id))
        return {**dict(branch), "title": body.title}


@router.delete("/branches/{branch_id}", status_code=204)
def delete_branch(branch_id: str, user: User, db: Db):
    with db.workspace_change(user["id"]) as connection:
        branch = owned_branch(connection, branch_id, user["id"])
        if branch["parentBranchId"] is None:
            raise HTTPException(400, "Delete the chat to remove its main branch")
        connection.execute("DELETE FROM branches WHERE id = ?", (branch_id,))
    return Response(status_code=204)


@router.get("/chats/{chat_id}/transfers")
def list_transfers(chat_id: str, user: User, db: Db):
    with db.transaction() as connection:
        owned_chat(connection, chat_id, user["id"])
        return transfers_for(connection, user["id"], chat_id)
