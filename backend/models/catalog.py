import asyncio
import re
from html.parser import HTMLParser
from urllib.parse import unquote, urlsplit

import httpx

from .errors import ModelError

MODEL_PART = r"[A-Za-z0-9][A-Za-z0-9_.-]*"
MODEL_NAME = re.compile(rf"(?:{MODEL_PART}/)?{MODEL_PART}(?::{MODEL_PART})?")
LIBRARY_MODEL = re.compile(MODEL_PART)


class LibraryLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.names: dict[str, None] = {}

    def handle_starttag(self, tag, attributes):
        if tag != "a":
            return
        href = dict(attributes).get("href") or ""
        url = urlsplit(href)
        if url.netloc or not url.path.startswith("/library/"):
            return
        name = unquote(url.path.removeprefix("/library/"))
        if "/" not in name and MODEL_NAME.fullmatch(name):
            self.names[name] = None


class OllamaLibrary:
    async def links(self, path: str, params=None):
        try:
            async with asyncio.timeout(10), httpx.AsyncClient(base_url="https://ollama.com") as client:
                response = await client.get(path, params=params)
                response.raise_for_status()
        except httpx.HTTPStatusError as error:
            if error.response.status_code == 404:
                raise ModelError(404, "Model not found in the Ollama library.") from error
            raise ModelError(502, "Ollama library is unavailable.") from error
        except (httpx.RequestError, TimeoutError) as error:
            raise ModelError(503, "Could not reach the Ollama library.") from error

        links = LibraryLinks()
        links.feed(response.text)
        return links.names

    async def search(self, query: str):
        return [name for name in await self.links("/search", {"q": query}) if ":" not in name][:40]

    async def variants(self, name: str):
        if not LIBRARY_MODEL.fullmatch(name):
            raise ModelError(400, "Choose a model from the Ollama library.")
        prefix = f"{name}:"
        return [tag for tag in await self.links(f"/library/{name}/tags") if tag.startswith(prefix)][:200]


def pull_name(value: str) -> str:
    if not MODEL_NAME.fullmatch(value):
        raise ModelError(400, "Enter an Ollama model name, optionally followed by :tag.")
    return value if ":" in value else f"{value}:latest"
