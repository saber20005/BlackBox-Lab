"""Synthetic evidence service; intentionally no real credentials or vulnerabilities."""
import json
import secrets
import hmac
from http.server import BaseHTTPRequestHandler, HTTPServer

def make_handler(flag):
    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(5)
        def log_message(self, *_):
            pass  # Never log flag submissions.
        def reply(self, status, data):
            body = json.dumps(data).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def do_GET(self):
            if self.path == "/status":
                self.reply(200, {"mission": "BB-LINUX-001", "status": "ready", "evidence": "/evidence"})
            elif self.path == "/evidence":
                self.reply(200, {"source": "synthetic training record", "event": "login_failed", "flag": flag})
            else:
                self.reply(404, {"error": "unknown route"})
        def do_POST(self):
            if self.path != "/verify":
                self.reply(404, {"error": "unknown route"})
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 1 <= size <= 256:
                    raise ValueError()
                if self.headers.get_content_type() != "application/json":
                    raise ValueError()
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict) or set(data) != {"flag"} or not isinstance(data["flag"], str):
                    raise ValueError()
                candidate = data["flag"].encode("utf-8")
                valid = hmac.compare_digest(candidate, flag.encode("ascii"))
            except (ValueError, UnicodeError, OSError):
                self.reply(400, {"error": "invalid submission"})
                return
            self.reply(200 if valid else 403, {"verified": valid, "scope": "local practice only"})
    return Handler

if __name__ == "__main__":
    flag = "BB{" + secrets.token_hex(16) + "}"
    with HTTPServer(("0.0.0.0", 8080), make_handler(flag)) as server:
        server.serve_forever()
