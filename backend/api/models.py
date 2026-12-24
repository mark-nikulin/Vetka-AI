from typing import Annotated

from fastapi import APIRouter, Query, Request

from .accounts import User
from .contracts import Identifier, Input

router = APIRouter()


class PullInput(Input):
    model: Identifier


@router.get("/models")
async def installed(request: Request, _user: User):
    return {"models": await request.app.state.ollama.models()}


@router.get("/models/search")
async def search(request: Request, _user: User, q: Annotated[str, Query(max_length=100)] = ""):
    return {"models": await request.app.state.library.search(q.strip())}


@router.get("/models/variants")
async def variants(request: Request, _user: User, name: Annotated[str, Query(min_length=1, max_length=100)]):
    return {"models": await request.app.state.library.variants(name)}


@router.get("/models/pull")
async def pull_status(request: Request, user: User):
    return {"pull": request.app.state.downloads.latest.get(user["id"])}


@router.post("/models/pull", status_code=202)
async def start_pull(body: PullInput, request: Request, user: User):
    return {"pull": request.app.state.downloads.start(user["id"], body.model)}
