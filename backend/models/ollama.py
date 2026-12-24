import asyncio
import json
import logging

import httpx
from ..config import Settings
from .errors import ModelError

logger = logging.getLogger(__name__)


class Ollama:
    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self.settings = settings
        self.transport = transport

    async def request(self, method, path, timeout, **kwargs):
        try:
            async with asyncio.timeout(timeout):
                async with httpx.AsyncClient(
                    base_url=self.settings.ollama_url, trust_env=False, transport=self.transport,
                    timeout=httpx.Timeout(timeout, connect=min(timeout, 3)),
                ) as client:
                    response = await client.request(method, path, **kwargs)
                    response.raise_for_status()
                    return response.json()
        except httpx.HTTPStatusError as error:
            status = error.response.status_code
            logger.warning("Ollama returned HTTP %s for %s", status, path)
            if status == 404 and path == "/api/chat":
                raise ModelError(400, "The selected model is unavailable. Reload the model list.") from error
            if status == 400:
                raise ModelError(400, "Ollama rejected the request. Check the model's thinking and image support.") from error
            raise ModelError(502, "Ollama failed to process the request.") from error
        except (httpx.TimeoutException, TimeoutError) as error:
            raise ModelError(504, "Ollama timed out.") from error
        except httpx.RequestError as error:
            raise ModelError(503, "Could not connect to Ollama. Check that the server is running.") from error
        except ValueError as error:
            raise ModelError(502, "Ollama returned invalid JSON.") from error

    async def models(self):
        result = await self.request("GET", "/api/tags", 5)
        if not isinstance(result, dict) or not isinstance(result.get("models"), list):
            raise ModelError(502, "Ollama returned an invalid model list.")
        names = set()
        for model in result["models"]:
            name = model.get("name") if isinstance(model, dict) else None
            if isinstance(name, str) and name:
                names.add(name)
        return sorted(names)

    async def chat(self, model: str, messages: list[dict], thinking: bool):
        payload = {"model": model, "messages": messages, "stream": False, "think": thinking}
        if self.settings.ollama_num_ctx:
            payload["options"] = {"num_ctx": self.settings.ollama_num_ctx}
        result = await self.request("POST", "/api/chat", self.settings.ollama_timeout, json=payload)

        message = result.get("message") if isinstance(result, dict) else None
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise ModelError(502, "Ollama returned no reply text.")
        return content

    async def pull(self, model: str):
        try:
            async with httpx.AsyncClient(
                base_url=self.settings.ollama_url, trust_env=False, transport=self.transport,
                timeout=httpx.Timeout(120, connect=3),
            ) as client:
                async with client.stream("POST", "/api/pull", json={"model": model, "stream": True}) as response:
                    response.raise_for_status()
                    async for line in response.aiter_lines():
                        if not line:
                            continue
                        event = json.loads(line)
                        if not isinstance(event, dict):
                            raise ModelError(502, "Ollama returned invalid download progress.")
                        if isinstance(event.get("error"), str):
                            raise ModelError(502, event["error"])
                        if not isinstance(event.get("status"), str):
                            raise ModelError(502, "Ollama returned invalid download progress.")
                        yield event
        except httpx.HTTPStatusError as error:
            message = "Model or tag not found." if error.response.status_code == 404 else "Ollama could not download the model."
            raise ModelError(502, message) from error
        except httpx.TimeoutException as error:
            raise ModelError(504, "Ollama stopped reporting download progress.") from error
        except httpx.RequestError as error:
            raise ModelError(503, "Could not connect to Ollama.") from error
        except ValueError as error:
            raise ModelError(502, "Ollama returned invalid download progress.") from error
