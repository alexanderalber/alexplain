"""Starts this deck: local server, then the browser opens.

Runs without arguments (Run button). Standard library only, no venv needed.
The server listens on 127.0.0.1 only, so it needs neither internet access nor
a firewall exception.

If demos live outside this folder (for example ../demos), set ROOT below to the
common parent folder so they are embedded same-origin.

The slide overview (index.html?edit) reorders slides by drag and drop and saves
the new order through the endpoint /_alexplain/edit (engine/deckedit.py). It only
answers requests from this machine, only writes .html files under ROOT and keeps
the previous version as index.html.bak.
"""
import functools
import http.server
import importlib.util
import json
import pathlib
import socket
import sys
import webbrowser

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE          # server root, e.g. HERE.parent
PAGE = "index.html"
FIRST_PORT = 8000


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows reads MIME types from the registry, where .js is sometimes
    # text/plain, and then ES modules do not load. So set them explicitly.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
        ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json",
        ".csv": "text/csv; charset=utf-8", ".html": "text/html; charset=utf-8",
    }
    # Keep-alive: the browser loads a deck over a few connections instead of
    # one per file (HTTP/1.0). A page in ?edit loads well over a hundred files,
    # and a socket per file piles up in TIME_WAIT on Windows. Every answer
    # carries a Content-Length; errors close the connection (send_error).
    protocol_version = "HTTP/1.1"
    timeout = 60   # an idle connection is closed after a minute

    def end_headers(self):
        # No cache: after every change a reload shows the current state.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.startswith("/_alexplain/"):
            return self.edit_request("GET")
        super().do_GET()

    def do_POST(self):
        if self.path.startswith("/_alexplain/"):
            return self.edit_request("POST")
        self.send_error(501, "Unsupported method ('POST')")

    def edit_request(self, method):
        """Slide overview endpoint: same machine and same origin only, see engine/deckedit.py."""
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        name = host.rsplit(":", 1)[0] if host.count(":") == 1 else host
        if name not in ("127.0.0.1", "localhost") or (origin is not None and origin != f"http://{host}"):
            self.close_connection = True   # the body, if any, is left unread
            return self.send_json(403, {"ok": False, "message": "Only same-origin requests from this machine."})
        deckedit = load_deckedit()
        if deckedit is None:
            if method == "GET":
                return self.send_json(200, {"writable": False, "message": "engine/deckedit.py missing, update the engine."})
            self.close_connection = True
            return self.send_json(501, {"ok": False, "message": "engine/deckedit.py missing, update the engine."})
        body = b""
        if method == "POST":
            length = int(self.headers.get("Content-Length") or 0)
            if length > 4 << 20:
                self.close_connection = True
                return self.send_json(413, {"ok": False, "message": "Request too large."})
            body = self.rfile.read(length)
        try:
            status, payload = deckedit.handle(method, self.path, body, self.directory)
        except Exception as e:   # a bug in deckedit must not kill the request silently
            status, payload = 500, {"ok": False, "message": f"{type(e).__name__}: {e}"}
        if method == "POST" and payload.get("message"):
            sys.stderr.write(payload["message"] + "\n")
        self.send_json(status, payload)

    def send_json(self, status, payload):
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        if self.close_connection:
            self.send_header("Connection", "close")
        self.end_headers()   # adds Cache-Control: no-store
        self.wfile.write(data)

    def log_message(self, fmt, *args):
        if not str(args[1] if len(args) > 1 else "").startswith(("2", "3")):
            sys.stderr.write("%s\n" % (fmt % args))

    def log_error(self, fmt, *args):
        # An idle keep-alive connection that the browser leaves open is closed after `timeout`;
        # http.server reports that as an error, but nothing went wrong.
        if fmt.startswith("Request timed out"):
            return
        super().log_error(fmt, *args)


_deckedit = []


def load_deckedit():
    """engine/deckedit.py of this deck (or of ROOT), loaded on first use; None for an old engine."""
    if not _deckedit:
        mod = None
        for path in (HERE / "engine" / "deckedit.py", pathlib.Path(ROOT) / "engine" / "deckedit.py"):
            if path.exists():
                spec = importlib.util.spec_from_file_location("alexplain_deckedit", path)
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
                break
        _deckedit.append(mod)
    return _deckedit[0]


class Server(http.server.ThreadingHTTPServer):
    # The default listen backlog of 5 refuses part of a burst of module
    # requests on Windows (a page that loads its engine never boots).
    request_queue_size = 128

    def handle_error(self, request, client_address):
        # The browser dropped a connection in the middle of an answer (a reload,
        # a change of page while files were still loading): nothing went wrong,
        # the file is fetched again. Real errors still print their traceback.
        if isinstance(sys.exc_info()[1], (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)


def free_port(start):
    for port in range(start, start + 50):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    raise SystemExit("No free port found.")


def main():
    port = free_port(FIRST_PORT)
    handler = functools.partial(Handler, directory=str(ROOT))
    server = Server(("127.0.0.1", port), handler)
    rel = (HERE / PAGE).relative_to(ROOT).as_posix()
    url = f"http://127.0.0.1:{port}/{rel}"
    print(f"Deck running at {url}  (stop: Ctrl+C)")
    webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
