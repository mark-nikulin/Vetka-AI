import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

DEFAULT_ENDPOINTS = (
    "https://api.openai.com/v1",
    "https://openrouter.ai/api/v1",
    "https://api.deepseek.com/v1",
    "https://api.groq.com/openai/v1",
    "https://api.mistral.ai/v1",
)
DEFAULT_KEY_FILE = Path.home() / ".config" / "vetka-ai" / "providers.key"
DEFAULT_ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173")
MAX_FILES = 8
MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_UPLOAD_BYTES = 20 * 1024 * 1024
MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 2 * 1024 * 1024


@dataclass(frozen=True)
class Settings:
    database: Path = Path("data/vetka.sqlite3")
    ollama_url: str = "http://127.0.0.1:11434"
    ollama_timeout: float = 180
    ollama_num_ctx: int | None = None
    max_context_chars: int = 24_000
    allowed_origins: tuple[str, ...] = DEFAULT_ORIGINS
    secure_cookies: bool = False
    key_file: Path = DEFAULT_KEY_FILE
    endpoints: tuple[str, ...] = DEFAULT_ENDPOINTS
    frontend_dir: Path | None = None

    def __post_init__(self):
        for endpoint in self.endpoints:
            url = urlsplit(endpoint)
            local = url.scheme == "http" and url.hostname in {"localhost", "127.0.0.1", "::1"}
            if (not url.hostname or url.username is not None or url.query or url.fragment or "\\" in endpoint
                    or any(char.isspace() for char in endpoint) or (url.scheme != "https" and not local)):
                raise ValueError("Provider endpoints require HTTPS or loopback HTTP without credentials, query or fragment")

    @classmethod
    def from_env(cls):
        origins = os.getenv("VETKA_ORIGINS")
        num_ctx = os.getenv("OLLAMA_NUM_CTX")
        frontend = os.getenv("VETKA_FRONTEND_DIR")
        return cls(
            database=Path(os.getenv("VETKA_DB_PATH", "data/vetka.sqlite3")),
            ollama_url=os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434"),
            ollama_timeout=float(os.getenv("OLLAMA_TIMEOUT", "180")),
            ollama_num_ctx=int(num_ctx) if num_ctx else None,
            max_context_chars=int(os.getenv("VETKA_MAX_CONTEXT_CHARS", "24000")),
            allowed_origins=tuple(
                origin.strip().rstrip("/") for origin in origins.split(",") if origin.strip()
            ) if origins is not None else DEFAULT_ORIGINS,
            secure_cookies=os.getenv("VETKA_SECURE_COOKIES") == "1",
            key_file=Path(os.getenv("VETKA_KEY_FILE", DEFAULT_KEY_FILE)).expanduser(),
            endpoints=tuple(dict.fromkeys((*DEFAULT_ENDPOINTS, *(
                url.strip().rstrip("/") for url in os.getenv("VETKA_API_ENDPOINTS", "").split(",") if url.strip()
            )))),
            frontend_dir=Path(frontend) if frontend else None,
        )
