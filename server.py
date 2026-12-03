"""Serves the notes app and passes questions to the AI, so the OpenRouter key never reaches the browser.
Run with `python server.py` and open http://127.0.0.1:5001.
"""
import logging
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, Response, jsonify, request, send_from_directory
from flask_wtf.csrf import CSRFError, CSRFProtect, generate_csrf
from markupsafe import escape
from werkzeug.exceptions import HTTPException

import ai
from ai import AIError

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env", override=True)  # .env wins over values VS Code left in the terminal.

# 5001 so it can run next to power-scaling-app on 5000.
PORT = 5001
# The debugger lets anyone who can open the page run Python code, so it's off unless FLASK_DEBUG=1.
DEBUG = os.environ.get("FLASK_DEBUG") == "1"

ERROR_STATUS = {
    "no_key": 500,
    "rate_minute": 429,
    "rate_day": 429,
    "timeout": 504,
    "bad_answer": 502,
    "unavailable": 503,
}

log = logging.getLogger(__name__)

# No static folder: only css/ and js/ are served (below), never server.py, .env or PLAN.md.
app = Flask(__name__, static_folder=None)
app.config.update(
    # Signs the session cookie that holds the CSRF token. A new key each start just means an open
    # page needs reloading after a restart.
    SECRET_KEY=secrets.token_hex(32),
    # bytes. Bigger requests get a 413. Fits 20,000 characters of notes plus 12 messages of 4,000,
    # even when every character takes 3 bytes (as in most non-Latin scripts).
    MAX_CONTENT_LENGTH=250_000,
    # Blocks DNS rebinding, where another website points its domain at 127.0.0.1 to read the page.
    TRUSTED_HOSTS=["127.0.0.1", "localhost"],
    SESSION_COOKIE_SAMESITE="Lax",
    WTF_CSRF_TIME_LIMIT=None,  # A page left open for hours keeps working.
)
# Checks the X-CSRFToken header on every POST, so other websites can't use up the day's requests.
csrf = CSRFProtect(app)


def error_response(message, status, kind):
    return jsonify({"error": message, "kind": kind}), status


@app.get("/")
def index():
    html = (BASE_DIR / "index.html").read_text(encoding="utf-8")
    meta = f'<meta name="csrf-token" content="{escape(generate_csrf())}">'
    html = html.replace("</head>", f"  {meta}\n</head>", 1)
    return Response(html, mimetype="text/html")


@app.get("/css/<path:name>")
def css(name):
    return send_from_directory(BASE_DIR / "css", name)


@app.get("/js/<path:name>")
def js(name):
    return send_from_directory(BASE_DIR / "js", name)


@app.post("/api/ask")
def ask():
    data = request.get_json(silent=True)
    try:
        if not isinstance(data, dict):
            data = {}
        messages = ai.check_messages(data.get("messages"))
        notes = ai.check_notes(data.get("notes"))
        box_count = ai.check_box_count(data.get("boxCount"))
    except ValueError as exc:
        return error_response(str(exc), 400, "bad_input")
    try:
        answer, actions, model = ai.ask(messages, notes, box_count)
    except AIError as exc:
        return error_response(exc.message, ERROR_STATUS[exc.kind], exc.kind)
    return jsonify({"answer": answer, "actions": actions, "model": model})


@app.after_request
def security_headers(resp):
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "no-referrer"
    return resp


@app.errorhandler(CSRFError)
def csrf_error(exc):
    log.warning("CSRF check failed: %s", exc.description)
    return error_response("The page is out of date. Reload it and try again.", 400, "csrf")


@app.errorhandler(HTTPException)
def http_error(exc):
    # The API always answers in JSON so the page can show the message.
    if request.path.startswith("/api/"):
        return error_response(exc.description, exc.code, "http")
    return exc


@app.errorhandler(Exception)
def unexpected_error(exc):
    log.exception("Unexpected error")
    if request.path.startswith("/api/"):
        return error_response("Something went wrong. Try again.", 500, "server")
    return "Something went wrong.", 500


logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

if __name__ == "__main__":
    # Loopback only, so other machines can't reach the app. Never use 0.0.0.0.
    app.run(host="127.0.0.1", port=PORT, debug=DEBUG)
