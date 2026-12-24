import json
import sqlite3
from collections import defaultdict
from contextlib import contextmanager, closing
from datetime import datetime, UTC, timedelta
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException


def new_id() -> str:
    return str(uuid4())


def timestamp(value: datetime | None = None) -> str:
    return (value or datetime.now(UTC)).isoformat(timespec="milliseconds")


class Database:
    def __init__(self, path: Path):
        self.path = path

    def connect(self):
        connection = sqlite3.connect(self.path, timeout=5)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    def initialize(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self.connect()) as connection:
            connection.execute("PRAGMA journal_mode = WAL")
            connection.executescript(Path(__file__).with_name("schema.sql").read_text())

    @contextmanager
    def transaction(self, *, write=False):
        with closing(self.connect()) as connection, connection:
            connection.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield connection

    @contextmanager
    def workspace_change(self, user_id: str):
        with self.transaction(write=True) as connection:
            yield connection
            if connection.total_changes:
                connection.execute("UPDATE users SET workspaceVersion = workspaceVersion + 1 WHERE id = ?", (user_id,))


def owned_chat(connection, chat_id: str, user_id: str) -> sqlite3.Row:
    chat = connection.execute("SELECT * FROM chats WHERE id = ?", (chat_id,)).fetchone()
    if chat is None:
        raise HTTPException(404, "Chat not found")
    if chat["userId"] != user_id:
        raise HTTPException(403, "Access to this chat is denied")
    return chat


def owned_branch(connection, branch_id: str, user_id: str) -> sqlite3.Row:
    branch = connection.execute("SELECT * FROM branches WHERE id = ?", (branch_id,)).fetchone()
    if branch is None:
        raise HTTPException(404, "Branch not found")
    owned_chat(connection, branch["chatId"], user_id)
    return branch


def branch_history(connection, branch: sqlite3.Row) -> list[sqlite3.Row]:
    lineage = [branch]
    while lineage[-1]["parentBranchId"] is not None:
        parent_id = lineage[-1]["parentBranchId"]
        lineage.append(connection.execute("SELECT * FROM branches WHERE id = ?", (parent_id,)).fetchone())

    history = []
    for current in reversed(lineage):
        if current["forkMessageId"] is not None:
            fork_index = next(index for index, item in enumerate(history) if item["id"] == current["forkMessageId"])
            del history[fork_index + 1:]
        history.extend(connection.execute(
            "SELECT * FROM messages WHERE branchId = ? ORDER BY createdAt", (current["id"],)
        ))
    return history


def branch_tail(connection, branch_id: str) -> sqlite3.Row | None:
    return connection.execute(
        "SELECT id, createdAt FROM messages WHERE branchId = ? ORDER BY createdAt DESC LIMIT 1", (branch_id,)
    ).fetchone()


def next_message_time(tail: sqlite3.Row | None) -> datetime:
    now = datetime.now(UTC)
    if tail is None:
        return now
    return max(now, datetime.fromisoformat(tail["createdAt"]) + timedelta(milliseconds=1))


def attachment_metadata(connection, user_id: str, branch_ids: set[str] | None = None):
    metadata = defaultdict(list)
    if branch_ids is not None and not branch_ids:
        return metadata

    scope = " AND b.id IN (" + ", ".join("?" for _ in branch_ids) + ")" if branch_ids else ""
    rows = connection.execute(f"""
        SELECT a.messageId, a.id, a.name, a.type
        FROM attachments a JOIN messages m ON m.id = a.messageId
        JOIN branches b ON b.id = m.branchId JOIN chats c ON c.id = b.chatId
        WHERE c.userId = ?{scope} ORDER BY a.id
    """, (user_id, *(branch_ids or ())))
    for row in rows:
        metadata[row["messageId"]].append({
            "id": row["id"], "name": row["name"], "type": row["type"],
            "path": f"messages/{row['messageId']}/attachments/{row['id']}",
        })
    return metadata


def public_message(row, attachments=()):
    message = dict(row)
    context = message.pop("requestContext", None)
    if context is not None:
        message["requestContext"] = json.loads(context)
    if attachments:
        message["attachments"] = list(attachments)
    return message


def workspace(connection, user_id: str):
    chats = [dict(row) for row in connection.execute(
        "SELECT * FROM chats WHERE userId = ? ORDER BY createdAt DESC, id", (user_id,)
    )]
    branches = [dict(row) for row in connection.execute("""
        SELECT b.* FROM branches b JOIN chats c ON c.id = b.chatId WHERE c.userId = ? ORDER BY b.rowid
    """, (user_id,))]
    metadata = attachment_metadata(connection, user_id)
    messages = [public_message(row, metadata[row["id"]]) for row in connection.execute("""
        SELECT m.* FROM messages m JOIN branches b ON b.id = m.branchId
        JOIN chats c ON c.id = b.chatId WHERE c.userId = ? ORDER BY m.createdAt, m.id
    """, (user_id,))]
    return {"chats": chats, "branches": branches, "messages": messages, "transfers": transfers_for(connection, user_id)}


def transfers_for(connection, user_id: str, chat_id: str | None = None):
    return [dict(row) for row in connection.execute("""
        SELECT t.* FROM transfers t
        JOIN messages s ON s.id = t.sourceMessageId JOIN branches sb ON sb.id = s.branchId
        JOIN messages r ON r.id = t.resultMessageId JOIN branches rb ON rb.id = r.branchId
        JOIN chats sc ON sc.id = sb.chatId JOIN chats rc ON rc.id = rb.chatId
        WHERE sc.userId = ? AND rc.userId = ? AND (? IS NULL OR ? IN (sc.id, rc.id))
        ORDER BY t.rowid
    """, (user_id, user_id, chat_id, chat_id))]
