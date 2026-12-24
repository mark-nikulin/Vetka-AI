import hashlib
import hmac
import re
import secrets
import time
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from .contracts import Credentials, Registration
from ..storage.sqlite import Database, new_id

COOKIE = "vetka_session"
SESSION_SECONDS = 14 * 24 * 60 * 60
router = APIRouter()


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def verifier(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**17, r=8, p=1, maxmem=192 * 1024**2)


def session_user(connection, token: str):
    return connection.execute("""
        SELECT u.id, u.name, u.email, u.workspaceVersion
        FROM sessions s JOIN users u ON u.id = s.userId
        WHERE s.tokenHash = ? AND s.expiresAt > ?
    """, (token_hash(token), int(time.time()))).fetchone()


def database(request: Request) -> Database:
    return request.app.state.database


Db = Annotated[Database, Depends(database)]


def current_user(request: Request, db: Db):
    with db.transaction() as connection:
        user = session_user(connection, request.cookies.get(COOKIE, ""))
    if user is None:
        raise HTTPException(401, "Authentication required")
    return {field: user[field] for field in ("id", "name", "email")}


User = Annotated[dict[str, str], Depends(current_user)]


def start_session(connection, request: Request, response: Response, user_id: str):
    now = int(time.time())
    token = secrets.token_urlsafe(32)
    connection.execute("DELETE FROM sessions WHERE expiresAt <= ? OR tokenHash = ?", (
        now, token_hash(request.cookies.get(COOKIE, "")),
    ))
    connection.execute("INSERT INTO sessions VALUES (?, ?, ?)", (token_hash(token), user_id, now + SESSION_SECONDS))
    response.set_cookie(
        COOKIE, token, max_age=SESSION_SECONDS, path="/api",
        httponly=True, secure=request.app.state.settings.secure_cookies, samesite="lax",
    )


@router.get("/session")
def get_session(user: User):
    return {"user": user}


@router.post("/session")
def login(body: Credentials, request: Request, response: Response, db: Db):
    with db.transaction() as connection:
        row = connection.execute("SELECT * FROM users WHERE email = ?", (body.email.casefold(),)).fetchone()
    salt = row["salt"] if row else bytes(16)
    candidate = verifier(body.password, salt)
    if row is None or not hmac.compare_digest(candidate, row["verifier"]):
        raise HTTPException(401, "Invalid credentials")
    with db.transaction(write=True) as connection:
        start_session(connection, request, response, row["id"])
    return {"user": {field: row[field] for field in ("id", "name", "email")}}


@router.post("/accounts", status_code=201)
def register(body: Registration, request: Request, response: Response, db: Db):
    email = body.email.casefold()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(body.password) < 8:
        raise HTTPException(400, "Enter a valid email address and a password with at least 8 characters")
    user = {"id": new_id(), "name": body.name, "email": email}
    salt = secrets.token_bytes(16)
    password_verifier = verifier(body.password, salt)
    with db.transaction(write=True) as connection:
        inserted = connection.execute("""
            INSERT INTO users (id, name, email, salt, verifier) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(email) DO NOTHING
        """, (user["id"], body.name, email, salt, password_verifier))
        if not inserted.rowcount:
            raise HTTPException(400, "An account with this email already exists")
        start_session(connection, request, response, user["id"])
    return {"user": user}


@router.delete("/session", status_code=204)
def logout(request: Request, db: Db):
    with db.transaction(write=True) as connection:
        connection.execute("DELETE FROM sessions WHERE tokenHash = ?", (token_hash(request.cookies.get(COOKIE, "")),))
    response = Response(status_code=204)
    response.delete_cookie(COOKIE, path="/api", secure=request.app.state.settings.secure_cookies, httponly=True)
    return response
