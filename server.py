import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import time
from contextlib import closing
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DATABASE = ROOT / "tasks.sqlite3"
STATUSES = ("todo", "inprogress", "done")
SESSION_SECONDS = 30 * 24 * 60 * 60
SESSION_COOKIE = "taskly_session"
ASSETS = {
    "/": ("index.html", "text/html"),
    "/index.html": ("index.html", "text/html"),
    "/app.js": ("app.js", "text/javascript"),
    "/styles.css": ("styles.css", "text/css"),
    "/favicon.svg": ("favicon.svg", "image/svg+xml"),
}


def valid_task(task):
    return (
        isinstance(task, dict)
        and isinstance(task.get("id"), str)
        and isinstance(task.get("text"), str)
        and task.get("status") in STATUSES
    )


def connect():
    db = sqlite3.connect(DATABASE)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600_000)


def token_hash(token):
    return hashlib.sha256(token.encode()).digest()


def read_tasks(db, user_id):
    return [
        dict(row)
        for row in db.execute(
            "SELECT id, text, status FROM tasks WHERE user_id = ? ORDER BY rowid DESC",
            (user_id,),
        )
    ]


def change_tasks(db, user_id, payload):
    action = payload.get("action")
    if action == "add" and valid_task(payload.get("task")):
        db.execute(
            "INSERT INTO tasks (user_id, id, text, status) VALUES (:user_id, :id, :text, :status) "
            "ON CONFLICT(user_id, id) DO NOTHING",
            {**payload["task"], "user_id": user_id},
        )
    elif action == "import" and isinstance(payload.get("tasks"), list):
        tasks = payload["tasks"]
        if not all(map(valid_task, tasks)):
            raise ValueError("Invalid tasks")
        db.executemany(
            "INSERT INTO tasks (user_id, id, text, status) VALUES (:user_id, :id, :text, :status) "
            "ON CONFLICT(user_id, id) DO NOTHING",
            ({**task, "user_id": user_id} for task in reversed(tasks)),
        )
    elif action == "move" and isinstance(payload.get("id"), str) and payload.get("status") in STATUSES:
        db.execute(
            "UPDATE tasks SET status = ? WHERE user_id = ? AND id = ?",
            (payload["status"], user_id, payload["id"]),
        )
    elif action == "delete" and isinstance(payload.get("id"), str):
        db.execute("DELETE FROM tasks WHERE user_id = ? AND id = ?", (user_id, payload["id"]))
    elif action == "clearCompleted":
        db.execute("DELETE FROM tasks WHERE user_id = ? AND status = 'done'", (user_id,))
    else:
        raise ValueError("Invalid task operation")


class TaskHandler(BaseHTTPRequestHandler):
    def respond(self, status, content_type, body, cookie=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        if cookie is not None:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, status, data, cookie=None):
        self.respond(status, "application/json", json.dumps(data).encode(), cookie)

    def session_token(self):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", "")).get(SESSION_COOKIE)
        except CookieError:
            return ""
        return cookie.value if cookie else ""

    def current_user(self, db):
        return db.execute(
            "SELECT users.id, users.username, users.created_at FROM sessions "
            "JOIN users ON users.id = sessions.user_id "
            "WHERE token_hash = ? AND expires_at > ?",
            (token_hash(self.session_token()), int(time.time())),
        ).fetchone()

    def send_tasks(self, payload=None):
        try:
            with closing(connect()) as db, db:
                user = self.current_user(db)
                if user is None:
                    self.send_json(401, {"error": "Sign in to access your tasks."})
                    return
                if payload is not None:
                    change_tasks(db, user["id"], payload)
                tasks = read_tasks(db, user["id"])
        except (ValueError, UnicodeError):
            self.send_error(400)
            return
        except sqlite3.Error:
            self.send_error(500)
            return
        self.send_json(200, tasks)

    def authenticate(self, db, payload):
        action = payload.get("action")
        if action == "changePassword":
            return self.change_password(db, payload)
        if action == "logout":
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(self.session_token()),))
            return 200, {"username": None}, f"{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
        username = payload.get("username")
        password = payload.get("password")
        if action not in ("signup", "login"):
            return 400, {"error": "Invalid account operation."}, None
        if not isinstance(username, str) or not re.fullmatch(r"[a-zA-Z0-9_]{3,32}", username):
            return 400, {"error": "Use 3 to 32 letters, numbers, or underscores for your username."}, None
        if not isinstance(password, str) or not 8 <= len(password) <= 128:
            return 400, {"error": "Use a password with 8 to 128 characters."}, None

        username = username.lower()
        if action == "signup":
            salt = secrets.token_bytes(16)
            digest = password_hash(password, salt)
            cursor = db.execute(
                "INSERT INTO users (username, salt, password_hash, created_at) "
                "VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) "
                "ON CONFLICT(username) DO NOTHING",
                (username, salt, digest),
            )
            if cursor.rowcount == 0:
                return 409, {"error": "That username is already taken."}, None
            user_id = cursor.lastrowid
            if db.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 1:
                db.execute("UPDATE tasks SET user_id = ? WHERE user_id IS NULL", (user_id,))
        else:
            user = db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
            digest = password_hash(password, user["salt"] if user else bytes(16))
            if user is None or not hmac.compare_digest(digest, user["password_hash"]):
                return 401, {"error": "Username or password is incorrect."}, None
            user_id = user["id"]
            db.execute("BEGIN IMMEDIATE")
            latest = db.execute("SELECT password_hash FROM users WHERE id = ?", (user_id,)).fetchone()
            if latest is None or not hmac.compare_digest(digest, latest["password_hash"]):
                return 401, {"error": "Username or password is incorrect."}, None

        token = secrets.token_urlsafe(32)
        now = int(time.time())
        db.execute("DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?", (
            now, token_hash(self.session_token()),
        ))
        db.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (token_hash(token), user_id, now + SESSION_SECONDS),
        )
        cookie = f"{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_SECONDS}"
        account = db.execute("SELECT username, created_at FROM users WHERE id = ?", (user_id,)).fetchone()
        return 200, dict(account), cookie

    def change_password(self, db, payload):
        user = self.current_user(db)
        if user is None:
            return 401, {"error": "Sign in again to change your password."}, None
        current = payload.get("currentPassword")
        replacement = payload.get("newPassword")
        if not all(isinstance(value, str) and 8 <= len(value) <= 128 for value in (current, replacement)):
            return 400, {"error": "Use passwords with 8 to 128 characters."}, None
        if current == replacement:
            return 400, {"error": "Choose a different new password."}, None
        password = db.execute("SELECT salt, password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
        if not hmac.compare_digest(password_hash(current, password["salt"]), password["password_hash"]):
            return 403, {"error": "Your current password is incorrect."}, None
        salt = secrets.token_bytes(16)
        cursor = db.execute(
            "UPDATE users SET salt = ?, password_hash = ? WHERE id = ? AND password_hash = ? "
            "AND EXISTS (SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?)",
            (salt, password_hash(replacement, salt), user["id"], password["password_hash"],
             token_hash(self.session_token()), int(time.time())),
        )
        if cursor.rowcount == 0:
            return 409, {"error": "Your account changed. Reload the page and try again."}, None
        db.execute(
            "DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?",
            (user["id"], token_hash(self.session_token())),
        )
        return 200, {"updated": True}, None

    def valid_host(self):
        host = self.headers.get("Host", "").split(":")[0].lower()
        if host in ("localhost", "127.0.0.1"):
            return True
        self.send_error(403)
        return False

    def do_GET(self):
        if not self.valid_host():
            return
        if self.path == "/api/history":
            try:
                with closing(connect()) as db:
                    user = self.current_user(db)
                    if user is None:
                        self.send_json(401, {"error": "Sign in to access your history."})
                        return
                    events = db.execute(
                        "SELECT text, action, status, occurred_at FROM task_history "
                        "WHERE user_id = ? ORDER BY id DESC",
                        (user["id"],),
                    ).fetchall()
            except sqlite3.Error:
                self.send_json(500, {"error": "Could not load task history."})
                return
            self.send_json(200, [dict(event) for event in events])
            return
        if self.path == "/api/session":
            try:
                with closing(connect()) as db:
                    user = self.current_user(db)
            except sqlite3.Error:
                self.send_json(500, {"error": "Could not load the current session."})
                return
            self.send_json(200, {"username": user["username"], "created_at": user["created_at"]}
                           if user else {"username": None})
            return
        if self.path == "/api/tasks":
            self.send_tasks()
            return
        asset = ASSETS.get(self.path)
        if asset is None:
            self.send_error(404)
            return
        name, content_type = asset
        self.respond(200, content_type, (ROOT / name).read_bytes())

    def do_POST(self):
        if not self.valid_host():
            return
        if self.path not in ("/api/tasks", "/api/session"):
            self.send_error(404)
            return
        if self.headers.get_content_type() != "application/json":
            self.send_error(415)
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 10_000_000:
                raise ValueError("Invalid request size")
            payload = json.loads(self.rfile.read(size))
            if not isinstance(payload, dict):
                raise ValueError("Expected a JSON object")
        except ValueError:
            self.send_error(400)
            return
        if self.path == "/api/tasks":
            self.send_tasks(payload)
            return
        try:
            with closing(connect()) as db, db:
                result = self.authenticate(db, payload)
        except (sqlite3.Error, UnicodeError):
            self.send_json(500, {"error": "Could not complete the account request."})
            return
        self.send_json(*result)


def initialize_database():
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute(
            "CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, "
            "salt BLOB NOT NULL, password_hash BLOB NOT NULL, created_at TEXT)"
        )
        if "created_at" not in {row["name"] for row in db.execute("PRAGMA table_info(users)")}:
            db.execute("ALTER TABLE users ADD COLUMN created_at TEXT")
        db.execute(
            "CREATE TABLE IF NOT EXISTS sessions (token_hash BLOB PRIMARY KEY, "
            "user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL)"
        )
        columns = {row["name"] for row in db.execute("PRAGMA table_info(tasks)")}
        migrate_tasks = bool(columns) and "user_id" not in columns
        if migrate_tasks:
            db.execute("ALTER TABLE tasks RENAME TO legacy_tasks")
        db.execute(
            "CREATE TABLE IF NOT EXISTS tasks ("
            "user_id INTEGER REFERENCES users(id), id TEXT NOT NULL, text TEXT NOT NULL, "
            "status TEXT NOT NULL CHECK (status IN ('todo', 'inprogress', 'done')), "
            "PRIMARY KEY (user_id, id))"
        )
        if migrate_tasks:
            db.execute("INSERT INTO tasks (id, text, status) SELECT id, text, status FROM legacy_tasks ORDER BY rowid")
            db.execute("DROP TABLE legacy_tasks")
        db.execute(
            "CREATE TABLE IF NOT EXISTS task_history ("
            "id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), "
            "text TEXT NOT NULL, action TEXT NOT NULL, status TEXT NOT NULL, "
            "occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))"
        )
        db.execute("CREATE INDEX IF NOT EXISTS task_history_user ON task_history (user_id, id)")
        db.execute("""
            CREATE TRIGGER IF NOT EXISTS task_history_added AFTER INSERT ON tasks
            WHEN NEW.user_id IS NOT NULL
            BEGIN
                INSERT INTO task_history (user_id, text, action, status)
                VALUES (NEW.user_id, NEW.text, 'added', NEW.status);
            END
        """)
        db.execute("""
            CREATE TRIGGER IF NOT EXISTS task_history_moved AFTER UPDATE OF status ON tasks
            WHEN NEW.user_id IS NOT NULL AND NEW.status <> OLD.status
            BEGIN
                INSERT INTO task_history (user_id, text, action, status)
                VALUES (NEW.user_id, NEW.text, 'moved', NEW.status);
            END
        """)
        db.execute("""
            CREATE TRIGGER IF NOT EXISTS task_history_removed AFTER DELETE ON tasks
            WHEN OLD.user_id IS NOT NULL
            BEGIN
                INSERT INTO task_history (user_id, text, action, status)
                VALUES (OLD.user_id, OLD.text, 'removed', OLD.status);
            END
        """)


def main():
    initialize_database()
    with ThreadingHTTPServer(("127.0.0.1", 8000), TaskHandler) as server:
        print("Taskly is running at http://localhost:8000", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
