import asyncio
import json
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from backend.config import Settings
from backend.main import create_app
from backend.models.ollama import Ollama


class WorkspaceApiTests(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.settings = Settings(database=Path(directory) / "test.sqlite3")
        self.prompts = []
        self.generation_started = threading.Event()
        self.finish_generation = threading.Event()
        ollama = Ollama(self.settings, httpx.MockTransport(self.model_response))
        self.app = create_app(self.settings, ollama)
        self.client = self.enterContext(TestClient(self.app))
        self.credentials = {"email": "owner@example.com", "password": "example password"}
        self.post("accounts", {"name": "Test Owner", **self.credentials}, 201)

    async def model_response(self, request):
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": "test:latest"}]})
        prompt = json.loads(request.content)
        self.prompts.append(prompt)
        last = prompt["messages"][-1]["content"]
        if last == "fail":
            raise httpx.ReadTimeout("test timeout", request=request)
        if last == "wait":
            self.generation_started.set()
            if not await asyncio.to_thread(self.finish_generation.wait, 10):
                raise AssertionError("Test did not unblock generation")
        return httpx.Response(200, json={"message": {"content": "Generated reply"}})

    def post(self, path, payload, status):
        response = self.client.post("/api/" + path, json=payload)
        self.assertEqual(response.status_code, status, response.text)
        return response.json()

    def new_chat(self, title="Chat"):
        chat = self.post("chats", {"title": title}, 201)
        return chat["chat"]["id"], chat["branch"]["id"]

    def fork(self, chat, parent, message, status=201):
        return self.post(f"chats/{chat}/branches", {
            "title": "Fork", "parentBranchId": parent, "forkMessageId": message,
        }, status)

    def send(self, branch, content, entries=(), file=None):
        fields = {
            "message": (None, json.dumps({
                "content": content, "history": list(entries), "model": "test:latest",
                "includedAttachmentIds": [0] if file else [],
            })),
        }
        if file:
            fields["file:0"] = file
        return self.client.post(f"/api/branches/{branch}/messages", files=fields)

    def history(self, branch):
        return self.client.get(f"/api/branches/{branch}/messages").raise_for_status().json()

    @staticmethod
    def entry(message, attachments=()):
        return {"messageId": message["id"], "attachmentIds": list(attachments)}

    def test_nested_forks_and_context_order(self):
        chat, root = self.new_chat()
        self.send(root, "Before fork", file=("note.txt", b"private note", "text/plain")).raise_for_status()
        first, reply = self.history(root)
        child = self.fork(chat, root, reply["id"])["id"]
        self.send(root, "Only in parent").raise_for_status()
        nested = self.fork(chat, child, first["id"])["id"]
        self.assertEqual([item["id"] for item in self.history(nested)], [first["id"]])
        self.assertEqual(self.fork(chat, child, self.history(root)[-1]["id"], 404)["message"],
                         "Fork message not found in the parent history")

        entries = [self.entry(reply), self.entry(first)]
        sent = self.send(child, "Follow-up", entries).raise_for_status().json()
        self.assertEqual(self.prompts[-1]["messages"], [
            {"role": "user", "content": "Before fork"},
            {"role": "assistant", "content": "Generated reply"},
            {"role": "user", "content": "Follow-up"},
        ])
        self.assertEqual(sent["requestContext"][:2], list(reversed(entries)))
        self.assertEqual(self.send(nested, "Invalid", [self.entry(reply)]).status_code, 400)
        self.assertEqual(self.send(child, "Invalid", [self.entry(first, [42])]).status_code, 400)
        self.assertEqual(self.client.delete(f"/api/branches/{child}").status_code, 204)
        self.assertEqual(self.client.get(f"/api/branches/{nested}/messages").status_code, 404)
        self.assertEqual(len(self.history(root)), 4)

    def test_copy_survives_source_deletion_and_new_session(self):
        source_chat, source = self.new_chat("Source")
        target_chat, target = self.new_chat("Target")
        original = self.send(source, "Source note", file=("fact.txt", b"transfer this", "text/plain"))
        original = original.raise_for_status().json()
        payload = {"sourceBranchId": source, "targetBranchId": target, "messageIds": [original["id"]]}
        copied = self.post("transfers", payload, 201)["messages"][0]
        self.assertEqual(self.post("transfers", payload, 200)["messages"], [])

        child = self.fork(target_chat, target, copied["id"])["id"]
        self.assertEqual(self.client.delete(f"/api/chats/{source_chat}").status_code, 204)
        self.assertEqual(self.client.delete("/api/session").status_code, 204)
        self.post("session", self.credentials, 200)
        self.assertEqual(self.history(child)[0]["id"], copied["id"])
        self.assertEqual(self.client.get("/api/" + copied["attachments"][0]["path"]).content, b"transfer this")
        self.send(child, "Read the file", [self.entry(copied, [0])]).raise_for_status()
        self.assertIn("transfer this", self.prompts[-1]["messages"][0]["content"])

        _, other = self.new_chat("Another chat")
        other_copy = self.post("transfers", {
            "sourceBranchId": child, "targetBranchId": other, "messageIds": [copied["id"]],
        }, 201)["messages"][0]
        self.assertEqual(other_copy["originId"], original["id"])
        self.assertEqual(self.post("transfers", {
            "sourceBranchId": other, "targetBranchId": target, "messageIds": [other_copy["id"]],
        }, 200)["messages"], [])
        self.assertEqual(self.client.delete(f"/api/branches/{child}").status_code, 204)
        self.assertEqual(self.client.get(f"/api/branches/{child}/messages").status_code, 404)

    def test_generation_failure_and_concurrent_writes(self):
        _, branch = self.new_chat()
        self.assertEqual(self.send(branch, "fail").status_code, 504)
        self.assertEqual(self.history(branch), [])
        with ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(self.send, branch, "wait")
            try:
                self.assertTrue(self.generation_started.wait(5))
                self.send(branch, "Concurrent message").raise_for_status()
            finally:
                self.finish_generation.set()
            self.assertEqual(pending.result(timeout=5).status_code, 409)
        self.assertEqual([row["content"] for row in self.history(branch)], ["Concurrent message", "Generated reply"])

    def test_account_isolation_and_invalid_origin(self):
        _, branch = self.new_chat()
        message = self.send(branch, "Secret", file=("test.txt", b"secret", "text/plain")).raise_for_status().json()
        with TestClient(self.app) as outsider:
            self.assertEqual(outsider.get("/api/workspace").status_code, 401)
            outsider.post("/api/accounts", json={
                "name": "Second User", "email": "second@example.com", "password": "example password",
            }).raise_for_status()
            self.assertEqual(outsider.get(f"/api/branches/{branch}/messages").status_code, 403)
            self.assertEqual(outsider.get("/api/" + message["attachments"][0]["path"]).status_code, 403)
            self.assertEqual(outsider.get("/api/workspace").json()["chats"], [])
        response = self.client.post("/api/chats", json={"title": "Denied"}, headers={"Origin": "http://example.net"})
        self.assertEqual(response.status_code, 403)


if __name__ == "__main__":
    unittest.main()
