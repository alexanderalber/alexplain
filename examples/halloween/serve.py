"""Starts the Halloween talk: local server, then the browser opens.

Runs without arguments (Run button). Standard library only, no venv needed.
The server listens on 127.0.0.1 only, so it needs neither internet access nor
a firewall exception.

If demos live outside this folder (say ../demos), set ROOT below to the common
parent folder so they are embedded same-origin.
"""
import functools
import http.server
import pathlib
import socket
import sys
import webbrowser

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]  # repo root: the example loads the engine from ../../engine
PAGE = "index.html"
FIRST_PORT = 8000


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows reads MIME types from the registry, where .js is sometimes listed as
    # text/plain, and then ES modules do not load. So pin them here.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
        ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json",
        ".csv": "text/csv; charset=utf-8", ".html": "text/html; charset=utf-8",
    }

    def end_headers(self):
        # No cache: after every change a reload shows the current state.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        if not str(args[1] if len(args) > 1 else "").startswith(("2", "3")):
            sys.stderr.write("%s\n" % (fmt % args))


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
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    rel = (HERE / PAGE).relative_to(ROOT).as_posix()
    url = f"http://127.0.0.1:{port}/{rel}"
    print(f"Talk running at {url}  (quit: Ctrl+C)")
    webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
