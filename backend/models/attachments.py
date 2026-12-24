import base64
from dataclasses import dataclass
from io import BytesIO
from zipfile import ZipFile

from defusedxml.ElementTree import fromstring
from fastapi import HTTPException
from PIL import Image, ImageOps
from pypdf import PdfReader

IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp"}
MAX_CONTEXT_IMAGE_BYTES = 12 * 1024 * 1024


@dataclass(frozen=True)
class Attachment:
    id: int
    name: str
    type: str
    data: bytes


def docx_text(data: bytes):
    with ZipFile(BytesIO(data)) as archive:
        with archive.open("word/document.xml") as stream:
            document = stream.read(8_000_001)
    if len(document) > 8_000_000:
        raise HTTPException(413, "DOCX document is too large")
    root = fromstring(document)
    for paragraph in root.iterfind(".//{*}p"):
        yield "".join(node.text or "" for node in paragraph.iterfind(".//{*}t"))


def pdf_text(data: bytes):
    reader = PdfReader(BytesIO(data))
    if reader.is_encrypted or len(reader.pages) > 100:
        raise HTTPException(400, "Use an unencrypted PDF with up to 100 pages")
    for page in reader.pages:
        yield page.extract_text()


def file_text(file: Attachment, budget: int):
    try:
        if file.name.lower().endswith(".pdf") or file.type == "application/pdf":
            parts = pdf_text(file.data)
        elif file.name.lower().endswith(".docx"):
            parts = docx_text(file.data)
        else:
            text = file.data.decode("utf-8-sig")
            if "\x00" in text:
                raise ValueError
            return text
        lines = []
        for part in parts:
            budget -= len(part) + 1
            if budget < 0:
                raise HTTPException(413, "Document exceeds the context limit")
            lines.append(part)
        text = "\n".join(lines)
        if not text.strip():
            raise ValueError
        return text
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(400, f"Cannot read {file.name}. Use UTF-8, a text PDF or DOCX, or exclude it.") from None


def photo(file: Attachment):
    try:
        with Image.open(BytesIO(file.data), formats=["PNG", "JPEG", "WEBP"]) as image:
            if image.width * image.height > 32_000_000:
                raise HTTPException(413, "Image exceeds 32 megapixels")
            image.thumbnail((4096, 4096))
            pixels = ImageOps.exif_transpose(image)
            output = BytesIO()
            fmt = "JPEG" if image.format == "JPEG" else "PNG"
            pixels = pixels.convert("RGB" if fmt == "JPEG" else "RGBA")
            pixels.info.clear()
            pixels.save(output, fmt, quality=92)
            return f"image/{fmt.lower()}", output.getvalue()
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(400, f"Cannot read {file.name}. Use a valid PNG, JPEG or WebP image.") from None


class Prompt:
    def __init__(self, max_chars: int, compatible: bool):
        self.messages = []
        self.remaining_chars = max_chars
        self.compatible = compatible
        self.image_bytes = 0

    def append(self, role: str, content: str, attachments: list[Attachment]):
        blocks = [content] if content else []
        images = []
        for file in attachments:
            if file.type in IMAGE_TYPES:
                mime, data = photo(file)
                self.image_bytes += len(data)
                if self.image_bytes > MAX_CONTEXT_IMAGE_BYTES:
                    raise HTTPException(413, "Too many images in context. Deselect some attachments.")
                encoded = base64.b64encode(data).decode("ascii")
                images.append(f"data:{mime};base64,{encoded}" if self.compatible else encoded)
            else:
                text = file_text(file, self.remaining_chars)
                blocks.append(f"[File: {file.name}]\n{text}\n[/File]")

        text = "\n\n".join(blocks)
        self.remaining_chars -= len(text)
        if self.remaining_chars < 0:
            raise HTTPException(413, "Context is too long. Deselect some messages or attachments.")
        if not text and not images:
            raise HTTPException(400, "A selected message has no text or attachments")
        message = {"role": role, "content": text}
        if images and self.compatible:
            parts = [{"type": "text", "text": text}] if text else []
            parts.extend({"type": "image_url", "image_url": {"url": url}} for url in images)
            message["content"] = parts
        elif images:
            message["images"] = images
        self.messages.append(message)
