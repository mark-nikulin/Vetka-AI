from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Identifier = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
AttachmentId = Annotated[int, Field(strict=True, ge=0, le=9_007_199_254_740_991)]


class Input(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")


class Credentials(Input):
    email: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=254)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=1024)]


class Registration(Credentials):
    name: Identifier


class Title(Input):
    title: Identifier


class BranchInput(Title):
    parentBranchId: Identifier
    forkMessageId: Identifier


class TransferInput(Input):
    sourceBranchId: Identifier
    targetBranchId: Identifier
    messageIds: list[Identifier] = Field(min_length=1, max_length=5000)


class ContextEntry(Input):
    messageId: Identifier
    attachmentIds: list[AttachmentId] = Field(max_length=8)


class Draft(Input):
    content: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100_000)]
    model: Identifier
    providerId: Identifier | None = None
    thinking: bool = False
    history: list[ContextEntry] = Field(max_length=5000)
    includedAttachmentIds: list[AttachmentId] = Field(max_length=8)
