#!/usr/bin/env python3
"""
Roadmap server.

  /              the roadmap page (index.html)
  /roadmap.json  built from content/ on every request (app/content.py)
  /materials/... the files your steps link to (the materials/ folder)
  /tutorials/... the videos made by tutorials/build.py (tutorials/generated/)
  /api/...       progress, saved to app/progress.db (SQLite)

Run:      python3 app/server.py          then open http://127.0.0.1:8765/
Options:  --port 8765
          --host 127.0.0.1     the address to listen on
Environment:
          ROADMAP_HOSTS        other names browsers may use for it, comma separated
          ROADMAP_DB           where to keep progress (default app/progress.db)

It listens on this computer only unless told otherwise (see README.md). Requests
must name an allowed Host, and writes must be JSON, so that a web page open in the
same browser cannot read or change your progress.

There is no login: everyone who can open the page shares one set of progress.
"""
import argparse
import json
import math
import os
import re
import sqlite3
import threading
from contextlib import closing
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

import content

APP_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(APP_DIR)
MATERIALS_DIR = os.path.join(PROJECT_DIR, "materials")
TUTORIALS_DIR = os.path.join(PROJECT_DIR, "tutorials", "generated")
TUTORIAL_TYPES = (".mp4", ".vtt", ".srt", ".jpg", ".json")
# Folders served under their own URL prefix.
MOUNTS = {"/materials/": MATERIALS_DIR, "/tutorials/": TUTORIALS_DIR}
BYTE_RANGE = re.compile(r"bytes=(\d*)-(\d*)$")
DB_PATH = os.environ.get("ROADMAP_DB") or os.path.join(APP_DIR, "progress.db")
VALID_STATUS = {"todo", "doing", "done"}
LOCAL_HOSTS = {"127.0.0.1", "localhost", "[::1]"}
# Other names or addresses it is reached by, such as a LAN address or a proxy's domain.
EXTRA_HOSTS = {h.strip().lower() for h in os.environ.get("ROADMAP_HOSTS", "").split(",") if h.strip()}
# Everything the browser needs. The database and the sources stay private.
WEB_FILES = ("index.html", "manifest.webmanifest")
WEB_DIRS = ("css", "js", "icons")

_db_lock = threading.Lock()


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def db_connect():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    # sqlite3's own "with" only commits, so closing() is needed to release the file.
    with closing(db_connect()) as conn, conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS node_progress (
                node_id    TEXT PRIMARY KEY,
                status     TEXT NOT NULL DEFAULT 'todo'
                           CHECK (status IN ('todo','doing','done')),
                notes      TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS exercise_progress (
                exercise_id TEXT PRIMARY KEY,
                done        INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0,1)),
                updated_at  TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS video_progress (
                tutorial_id TEXT PRIMARY KEY,
                position    REAL NOT NULL DEFAULT 0,
                watched     INTEGER NOT NULL DEFAULT 0 CHECK (watched IN (0,1)),
                updated_at  TEXT NOT NULL
            );
            """
        )


def read_state():
    with _db_lock, closing(db_connect()) as conn:
        nodes = {
            r["node_id"]: {"status": r["status"], "notes": r["notes"]}
            for r in conn.execute("SELECT node_id, status, notes FROM node_progress")
        }
        exercises = {
            r["exercise_id"]: bool(r["done"])
            for r in conn.execute("SELECT exercise_id, done FROM exercise_progress")
        }
        videos = {
            r["tutorial_id"]: {"position": r["position"], "watched": bool(r["watched"])}
            for r in conn.execute("SELECT tutorial_id, position, watched FROM video_progress")
        }
    return {"nodes": nodes, "exercises": exercises, "videos": videos}


def upsert(sql, params):
    with _db_lock, closing(db_connect()) as conn, conn:
        conn.execute(sql, params)


def video_index():
    """The rendered videos, by step id, from the manifest.json beside each one."""
    found = {}
    for folder in (os.path.join(TUTORIALS_DIR, name) for name in sorted(os.listdir(TUTORIALS_DIR))
                   if os.path.isdir(os.path.join(TUTORIALS_DIR, name))):
        try:
            with open(os.path.join(folder, "manifest.json"), encoding="utf-8") as fh:
                m = json.load(fh)
            if not os.path.isfile(os.path.join(folder, "video.mp4")):
                continue
            base, v = f"/tutorials/{os.path.basename(folder)}", m["sourceHash"][:8]
            found[m["id"]] = {**{k: m[k] for k in ("id", "title", "category", "objectives", "duration", "chapters")},
                              "video": f"{base}/video.mp4?v={v}", "captions": f"{base}/captions.vtt?v={v}",
                              "poster": f"{base}/poster.jpg?v={v}"}
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return {"tutorials": found}


class Handler(SimpleHTTPRequestHandler):
    timeout = 60    # drop stalled connections, e.g. a phone that lost signal
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".webmanifest": "application/manifest+json",
                      ".mp4": "video/mp4", ".vtt": "text/vtt", ".srt": "application/x-subrip",
                      # open material files in the browser instead of downloading them
                      **{e: "text/plain; charset=utf-8" for e in (".txt", ".md", ".csv", ".py", ".toml")}}
    range_left = None     # bytes still to send for a Range request

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=APP_DIR, **kwargs)

    def translate_path(self, path):
        clean = urlparse(path).path
        for prefix, folder in MOUNTS.items():
            if clean.startswith(prefix):
                rel = unquote(clean[len(prefix):])
                parts = [p for p in rel.split("/") if p not in ("", ".", "..")]
                return os.path.join(folder, *parts)
        return super().translate_path(path)

    def _is_public(self, path):
        """Whether a file (already resolved by translate_path) may be served."""
        target = os.path.normpath(path)
        if target == APP_DIR or target.startswith(MATERIALS_DIR + os.sep):
            return True
        if target.startswith(TUTORIALS_DIR + os.sep):
            return target.endswith(TUTORIAL_TYPES)
        parts = os.path.relpath(target, APP_DIR).split(os.sep)
        if len(parts) == 1:
            return parts[0] in WEB_FILES
        return parts[0] in WEB_DIRS

    def send_head(self):
        self.range_left = None
        path = self.translate_path(self.path)
        if "\0" in path or not self._is_public(path):
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        # Video seeking (and iPhones playing video at all) needs Range requests.
        wanted = BYTE_RANGE.match(self.headers.get("Range", ""))
        if wanted and any(wanted.groups()) and os.path.isfile(path):
            return self._send_range(path, *wanted.groups())
        return super().send_head()

    def _send_range(self, path, first, last):
        try:
            fh = open(path, "rb")
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        info = os.fstat(fh.fileno())
        if first:
            start = int(first)
            end = min(int(last), info.st_size - 1) if last else info.st_size - 1
        else:                                       # "-500": the last 500 bytes
            start, end = max(info.st_size - int(last), 0), info.st_size - 1
        if start > end:
            fh.close()
            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            self.send_header("Content-Range", f"bytes */{info.st_size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        self.send_response(HTTPStatus.PARTIAL_CONTENT)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Range", f"bytes {start}-{end}/{info.st_size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Last-Modified", self.date_time_string(int(info.st_mtime)))
        self.end_headers()
        fh.seek(start)
        self.range_left = end - start + 1
        return fh

    def copyfile(self, source, outputfile):
        if self.range_left is None:
            return super().copyfile(source, outputfile)
        while self.range_left > 0:
            chunk = source.read(min(64 * 1024, self.range_left))
            if not chunk:
                break
            outputfile.write(chunk)
            self.range_left -= len(chunk)

    def list_directory(self, path):
        self.send_error(HTTPStatus.NOT_FOUND)
        return None

    def handle(self):
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass    # the browser dropped a download (reload, or a closed PDF)

    def end_headers(self):
        # Make the browser re-check the page and its scripts after an update.
        path = getattr(self, "path", "")
        if not path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        if path.startswith(tuple(MOUNTS)):
            self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def _is_allowed_host(self):
        host = self.headers.get("Host", "").lower()
        name = host if host.endswith("]") else host.rsplit(":", 1)[0]
        return not host or name in LOCAL_HOSTS or name in EXTRA_HOSTS

    def _refuse_host(self):
        self.send_error(HTTPStatus.FORBIDDEN, explain="Unknown host name. Add it to ROADMAP_HOSTS.")

    def _send_json(self, payload, status=HTTPStatus.OK):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length = int(self.headers.get("Content-Length", 0) or 0)
        if length <= 0 or length > 64 * 1024:
            raise ValueError("missing or too large body")
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_HEAD(self):
        if not self._is_allowed_host():
            return self._refuse_host()
        return super().do_HEAD()

    def do_GET(self):
        if not self._is_allowed_host():
            return self._refuse_host()
        path = urlparse(self.path).path
        if path == "/api/state":
            return self._send_json(read_state())
        if path == "/roadmap.json":
            try:
                return self._send_json(content.load())
            except content.ContentError as error:
                return self._send_json({"problems": error.problems}, HTTPStatus.INTERNAL_SERVER_ERROR)
        if path == "/tutorials/index.json":
            return self._send_json(video_index() if os.path.isdir(TUTORIALS_DIR) else {"tutorials": {}})
        if path == "/api/export":
            body = json.dumps(read_state(), indent=2).encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Disposition", 'attachment; filename="roadmap-progress.json"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        if not self._is_allowed_host():
            return self._refuse_host()
        # A cross-site page can only send JSON after a preflight, which fails here.
        if self.headers.get_content_type() != "application/json":
            return self._send_json({"error": "expected JSON"},
                                   HTTPStatus.UNSUPPORTED_MEDIA_TYPE)
        try:
            data = self._read_json()
        except (ValueError, json.JSONDecodeError) as exc:
            return self._send_json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
        if not isinstance(data, dict):
            return self._send_json({"error": "expected an object"}, HTTPStatus.BAD_REQUEST)

        if path == "/api/node":
            node_id = str(data.get("id", ""))[:100]
            status = data.get("status")
            if not node_id or status not in VALID_STATUS:
                return self._send_json({"error": "bad id or status"}, HTTPStatus.BAD_REQUEST)
            upsert(
                """INSERT INTO node_progress (node_id, status, notes, updated_at)
                   VALUES (?, ?, '', ?)
                   ON CONFLICT(node_id) DO UPDATE SET status=excluded.status,
                                                      updated_at=excluded.updated_at""",
                (node_id, status, now()),
            )
            return self._send_json({"ok": True})

        if path == "/api/note":
            node_id = str(data.get("id", ""))[:100]
            text = str(data.get("text", ""))[:5000]
            if not node_id:
                return self._send_json({"error": "bad id"}, HTTPStatus.BAD_REQUEST)
            upsert(
                """INSERT INTO node_progress (node_id, status, notes, updated_at)
                   VALUES (?, 'todo', ?, ?)
                   ON CONFLICT(node_id) DO UPDATE SET notes=excluded.notes,
                                                      updated_at=excluded.updated_at""",
                (node_id, text, now()),
            )
            return self._send_json({"ok": True})

        if path == "/api/exercise":
            ex_id = str(data.get("id", ""))[:100]
            done = 1 if data.get("done") else 0
            if not ex_id:
                return self._send_json({"error": "bad id"}, HTTPStatus.BAD_REQUEST)
            upsert(
                """INSERT INTO exercise_progress (exercise_id, done, updated_at)
                   VALUES (?, ?, ?)
                   ON CONFLICT(exercise_id) DO UPDATE SET done=excluded.done,
                                                          updated_at=excluded.updated_at""",
                (ex_id, done, now()),
            )
            return self._send_json({"ok": True})

        if path == "/api/video":
            tutorial_id = str(data.get("id", ""))[:100]
            position = data.get("position")
            if (not tutorial_id or isinstance(position, bool) or not isinstance(position, (int, float))
                    or not math.isfinite(position) or not 0 <= position <= 36000):
                return self._send_json({"error": "bad id or position"}, HTTPStatus.BAD_REQUEST)
            upsert(
                """INSERT INTO video_progress (tutorial_id, position, watched, updated_at)
                   VALUES (?, ?, ?, ?)
                   ON CONFLICT(tutorial_id) DO UPDATE SET position=excluded.position,
                                                          watched=excluded.watched,
                                                          updated_at=excluded.updated_at""",
                (tutorial_id, round(float(position), 1), 1 if data.get("watched") is True else 0, now()),
            )
            return self._send_json({"ok": True})

        return self._send_json({"error": "not found"}, HTTPStatus.NOT_FOUND)

    def log_message(self, fmt, *args):
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()

    init_db()
    try:
        content.load()
    except content.ContentError as error:
        print("content/ has problems, shown on the page until they are fixed:", *error.problems, sep="\n  - ")
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    shown = "127.0.0.1" if args.host == "0.0.0.0" else args.host
    print(f"Roadmap:   http://{shown}:{args.port}/")
    print(f"Content:   {content.CONTENT}")
    print(f"Videos:    {TUTORIALS_DIR}")
    print(f"Database:  {DB_PATH}")
    print("Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
