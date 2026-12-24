import asyncio
from contextlib import aclosing
from dataclasses import dataclass
from typing import Literal

from .catalog import pull_name
from .errors import ModelError
from .ollama import Ollama


@dataclass
class Download:
    model: str
    status: Literal["downloading", "ready", "failed"] = "downloading"
    phase: str | None = None
    completed: int | None = None
    total: int | None = None
    error: str | None = None


class Downloads:
    def __init__(self, ollama: Ollama):
        self.ollama = ollama
        self.latest: dict[str, Download] = {}
        self.task: asyncio.Task | None = None

    def start(self, user: str, name: str) -> Download:
        model = pull_name(name)
        previous = self.latest.get(user)
        if self.task is not None and not self.task.done():
            if previous and previous.model == model and previous.status == "downloading":
                return previous
            raise ModelError(409, "Another model is downloading. Try again when it finishes.")

        download = self.latest[user] = Download(model)
        self.task = asyncio.create_task(self.run(download))
        return download

    async def run(self, download: Download):
        try:
            async with aclosing(self.ollama.pull(download.model)) as events:
                async for event in events:
                    download.phase = event["status"]
                    download.completed = event.get("completed")
                    download.total = event.get("total")
                    if download.phase == "success":
                        break
                else:
                    raise ModelError(502, "Ollama ended the download before finishing.")
            download.status = "ready"
        except ModelError as error:
            download.status = "failed"
            download.error = str(error)

    async def close(self):
        if self.task is not None and not self.task.done():
            self.task.cancel()
            await asyncio.gather(self.task, return_exceptions=True)
