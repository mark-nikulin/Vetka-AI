import asyncio

import httpx
from starlette.concurrency import run_in_threadpool

from ..storage.providers import credentials
from .errors import ModelError


class CompatibleAPI:
    def __init__(self, settings, database, transport=None):
        self.settings = settings
        self.database = database
        self.transport = transport

    async def request(self, user, provider, path, timeout, **kwargs):
        endpoint, token = await run_in_threadpool(credentials, self.database, self.settings, user, provider)
        try:
            async with asyncio.timeout(timeout), httpx.AsyncClient(
                transport=self.transport, trust_env=False, follow_redirects=False,
                timeout=httpx.Timeout(timeout, connect=8),
            ) as client:
                response = await client.request(
                    "GET" if path == "models" else "POST", f"{endpoint}/{path}",
                    headers={"Authorization": f"Bearer {token}"}, **kwargs,
                )
                if response.status_code in (401, 403):
                    raise ModelError(403, "Provider denied access. Check your key and model permissions.")
                if response.status_code in (402, 429):
                    raise ModelError(429, "Check your provider quota or try again later.")
                if response.status_code in (400, 404, 413, 422):
                    raise ModelError(400, "Check the model ID, supported inputs and API endpoint.")
                if not response.is_success:
                    raise ModelError(502, "Provider request failed.")
                result = response.json()
                if not isinstance(result, dict):
                    raise ValueError
                return result
        except (TimeoutError, httpx.TimeoutException):
            raise ModelError(504, "Provider timed out.") from None
        except (httpx.HTTPError, ValueError):
            raise ModelError(502, "Provider unavailable or invalid response.") from None

    async def models(self, user, provider):
        data = (await self.request(user, provider, "models", 15)).get("data")
        if not isinstance(data, list):
            raise ModelError(502, "Model list unavailable. Enter a model ID.")
        return sorted({row["id"] for row in data if isinstance(row, dict) and isinstance(row.get("id"), str)
                       and 0 < len(row["id"]) <= 200})

    async def chat(self, user, provider, model, messages):
        result = await self.request(user, provider, "chat/completions", 180,
                                    json={"model": model, "messages": messages, "stream": False})
        try:
            content = result["choices"][0]["message"]["content"]
        except (KeyError, TypeError, IndexError):
            content = None
        if not isinstance(content, str) or not content.strip():
            raise ModelError(502, "Provider returned no reply text.")
        return content

    async def transcribe(self, user, provider, model, audio, mime, extension):
        result = await self.request(user, provider, "audio/transcriptions", 120, data={"model": model},
                                    files={"file": (f"voice.{extension}", audio, mime)})
        text = result.get("text")
        if not isinstance(text, str) or not text.strip():
            raise ModelError(502, "No speech detected.")
        return text.strip()
