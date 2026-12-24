from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import FileResponse, JSONResponse
from starlette.staticfiles import StaticFiles

from .api import accounts, discussion, events, models, providers, workspace
from .api.request_limit import RequestLimit
from .config import Settings
from .models.catalog import OllamaLibrary
from .models.compatible import CompatibleAPI
from .models.downloads import Downloads
from .models.errors import ModelError
from .models.ollama import Ollama
from .storage.sqlite import Database


def create_app(settings: Settings | None = None, ollama: Ollama | None = None):
    settings = settings or Settings.from_env()
    database = Database(settings.database)
    ollama = ollama or Ollama(settings)
    downloads = Downloads(ollama)

    @asynccontextmanager
    async def lifespan(_app):
        await run_in_threadpool(database.initialize)
        try:
            yield
        finally:
            await downloads.close()

    app = FastAPI(title="VetkaAI", lifespan=lifespan)
    app.state.settings = settings
    app.state.database = database
    app.state.ollama = ollama
    app.state.compatible = CompatibleAPI(settings, database)
    app.state.library = OllamaLibrary()
    app.state.downloads = downloads

    @app.middleware("http")
    async def protect_browser_requests(request: Request, call_next):
        origin = request.headers.get("origin")
        if request.method in {"POST", "PATCH", "DELETE"} and origin is not None and origin not in settings.allowed_origins:
            return JSONResponse({"message": "Origin is not allowed"}, status_code=403)
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    app.add_middleware(RequestLimit)
    app.add_middleware(
        CORSMiddleware, allow_origins=list(settings.allowed_origins), allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE"], allow_headers=["Content-Type"],
    )

    @app.exception_handler(StarletteHTTPException)
    async def http_error(_request: Request, error: StarletteHTTPException):
        return JSONResponse({"message": error.detail}, status_code=error.status_code, headers=error.headers)

    @app.exception_handler(ModelError)
    async def model_error(_request: Request, error: ModelError):
        return JSONResponse({"message": str(error)}, status_code=error.status)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, error: RequestValidationError):
        issue = error.errors()[0]
        field = ".".join(map(str, issue["loc"][1:]))
        message = f"{field}: {issue['msg']}" if field else issue["msg"]
        return JSONResponse({"message": message}, status_code=400)

    @app.get("/api/health")
    def health():
        return {"app": "VetkaAI", "frontend": settings.frontend_dir is not None}

    for router in (accounts.router, workspace.router, discussion.router, events.router, models.router, providers.router):
        app.include_router(router, prefix="/api")

    if settings.frontend_dir is not None:
        index = settings.frontend_dir / "index.html"
        if not index.is_file():
            raise RuntimeError(f"Frontend build is missing: {index}")
        app.mount("/assets", StaticFiles(directory=settings.frontend_dir / "assets"), name="frontend-assets")

        @app.get("/{path:path}", include_in_schema=False)
        def frontend(path: str):
            if path == "api" or path.startswith("api/"):
                raise HTTPException(404, "API route not found")
            return FileResponse(index, headers={"Cache-Control": "no-cache"})

    return app


app = create_app()
