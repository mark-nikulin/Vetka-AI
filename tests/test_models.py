import asyncio
import json
import time
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
from fastapi.testclient import TestClient

from backend.config import Settings
from backend.main import create_app
from backend.models.catalog import LibraryLinks
from backend.models.ollama import Ollama


class ModelDownloadTests(unittest.TestCase):
    def test_library_links_keep_only_model_names_and_tags(self):
        page = LibraryLinks()
        page.feed("""
            <a href="/library/qwen2.5?tab=details">Qwen</a>
            <a href="/library/qwen2.5">Qwen</a>
            <a href="/library/qwen2.5%3A0.5b">Qwen 0.5B</a>
            <a href="/library/qwen2.5/tags">Tags</a>
            <a href="https://other.example/library/other">External</a>
        """)
        self.assertEqual(list(page.names), ["qwen2.5", "qwen2.5:0.5b"])

    def test_download_is_polled_and_installed_model_appears(self):
        installed = set()
        requests = []

        async def ollama(request):
            if request.url.path == "/api/tags":
                return httpx.Response(200, json={"models": [{"name": model} for model in installed]})

            payload = json.loads(request.content)
            requests.append(payload)
            await asyncio.sleep(0.1)
            if payload["model"] == "missing:latest":
                return httpx.Response(200, text='{"error":"Could not find that tag"}\n')
            installed.add(payload["model"])
            return httpx.Response(200, text='{"status":"pulling","completed":5,"total":10}\n{"status":"success"}\n')

        folder = self.enterContext(TemporaryDirectory())
        settings = Settings(database=Path(folder) / "vetka.sqlite3")
        app = create_app(settings, Ollama(settings, httpx.MockTransport(ollama)))
        with TestClient(app) as client:
            self.assertEqual(client.get("/api/models/pull").status_code, 401)
            client.post("/api/accounts", json={
                "email": "models@example.com", "name": "Models", "password": "test password",
            }).raise_for_status()
            self.assertEqual(client.get("/api/models/pull").json(), {"pull": None})
            self.assertEqual(client.post("/api/models/pull", json={"model": "https://example.com/model"}).status_code, 400)

            accepted = client.post("/api/models/pull", json={"model": "test"})
            self.assertEqual(accepted.status_code, 202)
            self.assertEqual(accepted.json()["pull"]["status"], "downloading")
            self.assertEqual(client.post("/api/models/pull", json={"model": "test:latest"}).status_code, 202)
            self.assertEqual(client.post("/api/models/pull", json={"model": "another"}).status_code, 409)
            finished = self.finished_pull(client)
            self.assertEqual(finished["status"], "ready")
            self.assertEqual(client.get("/api/models").json(), {"models": ["test:latest"]})
            self.assertEqual(requests, [{"model": "test:latest", "stream": True}])

            client.post("/api/models/pull", json={"model": "missing"}).raise_for_status()
            failed = self.finished_pull(client)
            self.assertEqual(failed["status"], "failed")
            self.assertEqual(failed["error"], "Could not find that tag")

    def finished_pull(self, client):
        for _ in range(100):
            pull = client.get("/api/models/pull").raise_for_status().json()["pull"]
            if pull["status"] != "downloading":
                return pull
            time.sleep(0.02)
        self.fail("The download did not complete")


if __name__ == "__main__":
    unittest.main()
