import os
import stat
from pathlib import Path

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import HTTPException

from .sqlite import Database, new_id


def cipher(path: Path, *, create=False):
    try:
        if create:
            path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            try:
                fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            except FileExistsError:
                pass
            else:
                with os.fdopen(fd, "wb") as file:
                    file.write(AESGCM.generate_key(bit_length=256))
        with os.fdopen(os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)), "rb") as file:
            info = os.fstat(file.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_size != 32:
                raise ValueError
            if os.name == "posix" and (info.st_uid != os.getuid() or info.st_mode & 0o077):
                raise ValueError
            return AESGCM(file.read())
    except (OSError, ValueError):
        raise HTTPException(503, "Cannot access the private VetkaAI key file. Check its path and permissions.") from None


def save_provider(db: Database, path: Path, user: str, endpoint: str, token: str):
    provider_id = new_id()
    nonce = os.urandom(12)
    binding = f"{user}:{provider_id}:{endpoint}".encode()
    with db.transaction(write=True) as conn:
        encrypted = cipher(path, create=True).encrypt(nonce, token.encode(), binding)
        conn.execute("""
            INSERT INTO providers (id, userId, endpoint, secret) VALUES (?, ?, ?, ?)
            ON CONFLICT(userId, endpoint) DO UPDATE SET id=excluded.id, secret=excluded.secret
        """, (provider_id, user, endpoint, nonce + encrypted))
    return {"id": provider_id, "endpoint": endpoint}


def credentials(db: Database, settings, user: str, provider_id: str):
    with db.transaction() as conn:
        row = conn.execute("SELECT endpoint, secret FROM providers WHERE userId=? AND id=?",
                           (user, provider_id)).fetchone()
    if row is None or row["endpoint"] not in settings.endpoints:
        raise HTTPException(404, "Connection unavailable. Select a provider again.")
    endpoint, secret = row
    binding = f"{user}:{provider_id}:{endpoint}".encode()
    try:
        token = cipher(settings.key_file).decrypt(secret[:12], secret[12:], binding)
    except (InvalidTag, ValueError):
        raise HTTPException(503, "Cannot unlock this API key. Reconnect the provider.") from None
    return endpoint, token.decode()
