import fcntl
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import ProxyHandler, build_opener

PROJECT = Path(__file__).resolve().parent.parent
CACHE = PROJECT / ".vetka"
FRONTEND = CACHE / "frontend"
LOG = CACHE / "desktop.log"
PYTHON = PROJECT / ".venv" / "bin" / "python"
PORT = int(os.getenv("VETKA_DESKTOP_PORT", "8765"))
ORIGIN = f"http://127.0.0.1:{PORT}"
OLLAMA = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
HTTP = build_opener(ProxyHandler({}))


def read_json(url):
    try:
        with HTTP.open(url, timeout=0.5) as response:
            return json.load(response)
    except (OSError, ValueError):
        return {}


def ready():
    return read_json(f"{ORIGIN}/api/health") == {"app": "VetkaAI", "frontend": True}


def open_vetka():
    if os.getenv("VETKA_DESKTOP_NO_BROWSER") != "1":
        subprocess.run(["/usr/bin/open", ORIGIN], check=True)


def wait_for_api(server=None, timeout=20):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        if ready():
            return
        if server is not None and server.poll() is not None:
            break
        time.sleep(0.2)
    raise RuntimeError(f"VetkaAI не запустилась на порту {PORT}. Проверьте журнал.")


def stale(target, sources):
    return not target.is_file() or any(source.stat().st_mtime_ns > target.stat().st_mtime_ns for source in sources)


def prepare(log):
    def run(*arguments, env=None):
        subprocess.run(arguments, check=True, cwd=PROJECT, env=env, stdout=log, stderr=subprocess.STDOUT)

    if sys.version_info < (3, 11):
        raise RuntimeError("Для VetkaAI нужен Python 3.11 или новее.")
    if shutil.which("npm") is None:
        raise RuntimeError("Для первой сборки VetkaAI нужен Node.js 22.22 или новее.")
    if not PYTHON.exists():
        run(sys.executable, "-m", "venv", ".venv")

    requirements = PROJECT / "backend" / "requirements.txt"
    installed = PROJECT / ".venv" / ".vetka-requirements"
    if stale(installed, [requirements]):
        run(PYTHON, "-m", "pip", "--disable-pip-version-check", "install", "-r", requirements)
        installed.touch()

    dependencies = PROJECT / "node_modules" / ".package-lock.json"
    manifests = [PROJECT / "package.json", PROJECT / "package-lock.json"]
    if stale(dependencies, [PROJECT / "package-lock.json"]):
        run("npm", "ci", "--prefer-offline")

    source_files = [
        *manifests, dependencies, PROJECT / "index.html", PROJECT / "vite.config.mts",
        PROJECT / "src", PROJECT / "public", *(PROJECT / "src").rglob("*"), *(PROJECT / "public").rglob("*"),
    ]
    index = FRONTEND / "index.html"
    if stale(index, source_files) or not (FRONTEND / "assets").is_dir():
        env = {**os.environ, "VITE_API_MODE": "prod", "VITE_API_URL": "", "VITE_WS_URL": ""}
        with tempfile.TemporaryDirectory(dir=CACHE) as directory:
            build = Path(directory)
            run("npm", "run", "build", "--", "--outDir", build, env=env)
            FRONTEND.mkdir(exist_ok=True)
            for file in build.rglob("*"):
                if file.is_file() and file != build / "index.html":
                    target = FRONTEND / file.relative_to(build)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    file.replace(target)
            (build / "index.html").replace(index)


def start_ollama(log):
    if OLLAMA != "http://127.0.0.1:11434" or "models" in read_json(f"{OLLAMA}/api/tags"):
        return None
    executable = shutil.which("ollama")
    if executable:
        return subprocess.Popen([executable, "serve"], stdout=log, stderr=subprocess.STDOUT)
    for directory in (Path("/Applications"), Path.home() / "Applications"):
        app = directory / "Ollama.app"
        if app.exists():
            subprocess.Popen(["/usr/bin/open", "-a", app], stdout=log, stderr=subprocess.STDOUT)
            return None
    print("Установите Ollama, чтобы скачивать модели и генерировать ответы.", file=log, flush=True)
    return None


def stop(process):
    if process is not None and process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def serve():
    CACHE.mkdir(exist_ok=True)
    with (CACHE / "desktop.lock").open("a+") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            wait_for_api(timeout=300)
            return

        if ready():
            return
        lock.seek(0)
        lock.truncate()
        lock.write(str(os.getpid()))
        lock.flush()

        with LOG.open("w") as log:
            prepare(log)
            ollama = start_ollama(log)
            api = None
            try:
                origins = os.getenv("VETKA_ORIGINS", "").split(",")
                env = {
                    **os.environ, "VETKA_FRONTEND_DIR": str(FRONTEND),
                    "VETKA_ORIGINS": ",".join([ORIGIN, *origins]), "VETKA_SECURE_COOKIES": "0",
                }
                api = subprocess.Popen(
                    [PYTHON, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", str(PORT)],
                    cwd=PROJECT, env=env, stdout=log, stderr=subprocess.STDOUT,
                )
                wait_for_api(api)
                if api.wait() != 0:
                    raise RuntimeError("Сервер VetkaAI завершился с ошибкой.")
            finally:
                stop(api)
                stop(ollama)


def launch():
    CACHE.mkdir(exist_ok=True)
    if ready():
        with (CACHE / "launcher.log").open("ab") as log:
            prepare(log)
        backend = PROJECT / "backend"
        sources = [Path(__file__), backend / "requirements.txt", *backend.rglob("*.py"), *backend.rglob("*.sql")]
        if stale(CACHE / "desktop.lock", sources):
            stop_desktop(wait=True)
    if not ready():
        with (CACHE / "launcher.log").open("ab") as log:
            server = subprocess.Popen(
                [sys.executable, __file__, "--serve"], cwd=PROJECT, stdout=log,
                stderr=subprocess.STDOUT, start_new_session=True,
            )
            wait_for_api(server, timeout=300)
    open_vetka()


def stop_desktop(wait=False):
    CACHE.mkdir(exist_ok=True)
    with (CACHE / "desktop.lock").open("a+") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            lock.seek(0)
            pid = lock.read().strip()
            if pid.isdecimal():
                try:
                    os.kill(int(pid), signal.SIGTERM)
                except ProcessLookupError:
                    return
                if wait:
                    until = time.monotonic() + 30
                    while True:
                        try:
                            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                            return
                        except BlockingIOError:
                            if time.monotonic() >= until:
                                raise RuntimeError("Сервер VetkaAI ещё завершает работу. Повторите запуск позже.")
                            time.sleep(0.2)


def interrupted(_signal, _frame):
    raise KeyboardInterrupt


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGINT, interrupted)
    action = sys.argv[1] if len(sys.argv) > 1 else ""
    try:
        if action == "--stop":
            stop_desktop()
        elif action == "--serve":
            serve()
        else:
            launch()
    except KeyboardInterrupt:
        pass
    except Exception as error:
        print(f"{error}\n{LOG}", file=sys.stderr)
        if action != "--serve" and os.getenv("VETKA_DESKTOP_NO_BROWSER") != "1":
            subprocess.run([
                "/usr/bin/osascript", "-e",
                'on run argv\n display alert "VetkaAI" message (item 1 of argv)\n end run',
                f"{error}\nЖурнал: {LOG}",
            ], check=False)
        sys.exit(1)
