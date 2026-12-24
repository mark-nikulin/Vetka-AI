import base64
import json
import os
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import httpx
from fastapi.testclient import TestClient
from PIL import Image
from PIL.PngImagePlugin import PngInfo
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from backend.config import Settings
from backend.main import create_app
from backend.models.ollama import Ollama


def photo():
    output = BytesIO()
    metadata = PngInfo()
    metadata.add_text("Comment", "private location")
    Image.new("RGB", (5, 5), "blue").save(output, "PNG", pnginfo=metadata)
    return output.getvalue()


def document():
    output = BytesIO()
    with ZipFile(output, "w") as archive:
        archive.writestr("word/document.xml", '<w:document xmlns:w="word"><w:p><w:r><w:t>Doc text</w:t>'
                         '</w:r></w:p></w:document>')
    return output.getvalue()


def pdf():
    output = BytesIO()
    writer = PdfWriter()
    page = writer.add_blank_page(200, 200)
    font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
                             NameObject("/BaseFont"): NameObject("/Helvetica")})
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font}),
    })
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 20 150 Td (PDF text) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(stream)
    writer.write(output)
    return output.getvalue()


class ProviderTests(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.settings = Settings(database=root / "db.sqlite3", key_file=root / "keys" / "private.key")
        self.requests = []
        transport = httpx.MockTransport(self.reply)
        self.app = create_app(self.settings, Ollama(self.settings, transport))
        self.app.state.compatible.transport = transport
        self.client = self.enterContext(TestClient(self.app))
        self.account = {"name": "A", "email": "owner@example.com", "password": "test password"}
        self.client.post("/api/accounts", json=self.account).raise_for_status()
        self.branch = self.client.post("/api/chats", json={"title": "A"}).json()["branch"]["id"]
        self.endpoint = self.settings.endpoints[0]
        self.token = "test-value-" + os.urandom(15).hex()
        self.provider = self.connect()
        self.path = "/api/providers/" + self.provider["id"]

    def connect(self):
        result = self.client.post("/api/providers", json={"endpoint": self.endpoint, "apiKey": self.token})
        self.assertEqual(result.status_code, 201)
        self.assertEqual(set(result.json()), {"id", "endpoint"})
        return result.json()

    async def reply(self, request):
        self.requests.append(request)
        if request.url.path == "/api/chat":
            self.assertNotIn("authorization", request.headers)
            return httpx.Response(200, json={"message": {"content": "Ollama answer"}})
        self.assertEqual(request.headers["authorization"], "Bearer " + self.token)
        self.assertEqual(request.url.host, "api.openai.com")
        if request.url.path == "/v1/models":
            return httpx.Response(200, json={"data": [{"id": "vision"}, {"id": "vision"}]})
        if request.url.path == "/v1/audio/transcriptions":
            return httpx.Response(200, json={"text": "Draft only"})
        self.assertEqual(request.url.path, "/v1/chat/completions")
        return httpx.Response(200, json={"choices": [{"message": {"content": "API answer"}}]})

    def send(self, files=(), history=(), local=False):
        message = {"model": "vision", "content": "read", "includedAttachmentIds": list(range(len(files))),
                   "history": list(history)}
        if not local:
            message["providerId"] = self.provider["id"]
        fields = {"message": (None, json.dumps(message)), **{f"file:{n}": item for n, item in enumerate(files)}}
        return self.client.post(f"/api/branches/{self.branch}/messages", files=fields)

    def test_private_key_storage_rotation_and_deletion(self):
        self.assertEqual(self.client.get("/api/providers").json()["providers"], [self.provider])
        self.assertNotIn(self.token, self.client.get("/api/workspace").text)
        if os.name == "posix":
            self.assertEqual(self.settings.key_file.stat().st_mode & 0o777, 0o600)
        for path in self.settings.database.parent.glob("db.sqlite3*"):
            self.assertNotIn(self.token.encode(), path.read_bytes())
        with TestClient(create_app(self.settings)) as client:
            client.app.state.compatible.transport = httpx.MockTransport(self.reply)
            client.post("/api/session", json={k: self.account[k] for k in ("email", "password")}).raise_for_status()
            self.assertEqual(client.get(self.path + "/models").json(), {"models": ["vision"]})
        self.token = "replacement-value"
        new = self.connect()
        self.assertEqual(self.send().status_code, 404)
        path = "/api/providers/" + new["id"]
        self.client.get(path + "/models").raise_for_status()
        self.assertEqual(self.client.delete(path).status_code, 204)
        self.assertEqual(self.client.get(path + "/models").status_code, 404)
        self.assertEqual(self.client.get("/api/providers").json()["providers"], [])

    def test_ownership_and_endpoint_validation(self):
        with TestClient(self.app) as outsider:
            self.assertEqual(outsider.get("/api/providers").status_code, 401)
            outsider.post("/api/accounts", json={**self.account, "email": "other@example.com"}).raise_for_status()
            self.assertEqual(outsider.get("/api/providers").json()["providers"], [])
            self.assertEqual(outsider.get(self.path + "/models").status_code, 404)
            self.assertEqual(outsider.delete(self.path).status_code, 404)
            self.assertEqual(outsider.post(self.path + "/transcriptions", files={"file": ("a", b"a", "audio/webm")},
                                           data={"model": "speech"}).status_code, 404)
        for endpoint, key in [("https://unknown.example/v1", self.token), (self.endpoint, "x\ny")]:
            response = self.client.post("/api/providers", json={"endpoint": endpoint, "apiKey": key})
            self.assertEqual(response.status_code, 400)
            self.assertNotIn(self.token, response.text)
        self.assertFalse(self.requests)

    def test_provider_error_is_private_and_atomic(self):
        for status, expected in [(401, 403), (429, 429), (307, 502), (500, 502)]:
            self.app.state.compatible.transport = httpx.MockTransport(
                lambda _: httpx.Response(status, headers={"location": "https://other.example"}, text=self.token))
            response = self.send()
            self.assertEqual(response.status_code, expected)
            self.assertNotIn(self.token, response.text)
        self.assertEqual(self.client.get("/api/workspace").json()["messages"], [])
        self.settings.key_file.write_bytes(os.urandom(32))
        self.assertEqual(self.send().status_code, 503)

    def test_media_context_and_reuse_in_ollama(self):
        image = photo()
        sent = self.send([("photo.png", image, "image/png"), ("api.ts", b"const n = 12", "video/mp2t"),
                          ("sample.docx", document()), ("notes.pdf", pdf())]).raise_for_status().json()
        body = json.loads(self.requests[-1].content)
        self.assertEqual(set(body), {"messages", "model", "stream"})
        text, picture = body["messages"][0]["content"]
        self.assertIn("const n = 12", text["text"])
        self.assertIn("Doc text", text["text"])
        self.assertIn("PDF text", text["text"])
        url = picture["image_url"]["url"]
        self.assertTrue(url.startswith("data:image/png;base64,"))
        self.assertNotIn(b"private location", base64.b64decode(url.split(",")[1]))
        self.assertEqual(self.client.get("/api/" + sent["attachments"][0]["path"]).content, image)
        self.send(history=[{"messageId": sent["id"], "attachmentIds": [0, 1]}], local=True).raise_for_status()
        past = json.loads(self.requests[-1].content)["messages"][0]
        self.assertEqual(past["images"], [url.split(",")[1]])
        self.assertIn("const n = 12", past["content"])
        self.assertNotIn("Doc text", past["content"])
        self.assertEqual(self.send([("photo.png", b"fake", "image/png")]).status_code, 400)
        self.assertEqual(self.send([("binary", b"\x00binary")]).status_code, 400)
        self.assertEqual(len(self.requests), 2)

    def test_voice_does_not_create_a_message(self):
        path = self.path + "/transcriptions"
        result = self.client.post(path, files={"file": ("a", b"sample", "audio/webm;codecs=opus")},
                                  data={"model": "speech"})
        self.assertEqual(result.json(), {"text": "Draft only"})
        self.assertIn(b"sample", self.requests[-1].content)
        self.assertIn(b"speech", self.requests[-1].content)
        self.assertEqual(self.client.get("/api/workspace").json()["messages"], [])
        bad = self.client.post(path, files={"file": ("a", b"bad", "text/plain")}, data={"model": "speech"})
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(len(self.requests), 1)
