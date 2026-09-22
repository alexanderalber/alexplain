"""Startet diesen Vortrag: lokaler Server, danach öffnet sich der Browser.

Ohne Argumente lauffähig (Run-Button). Nur Standardbibliothek, kein venv nötig.
Der Server hört nur auf 127.0.0.1, braucht also weder Internet noch eine
Firewall-Freigabe.

Liegen Demos außerhalb dieses Ordners (etwa ../demos), ROOT unten auf den
gemeinsamen Elternordner setzen, damit sie same-origin eingebettet werden.
"""
import functools
import http.server
import pathlib
import socket
import sys
import webbrowser

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]  # Repo-Wurzel: das Beispiel lädt die Engine aus ../../engine
PAGE = "tune.html"  # Tuning-Deck; das Beispiel selbst ist index.html
FIRST_PORT = 8000


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows liest MIME-Typen aus der Registry, dort steht .js manchmal als
    # text/plain, und dann laden ES-Module nicht. Deshalb fest vorgeben.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
        ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json",
        ".csv": "text/csv; charset=utf-8", ".html": "text/html; charset=utf-8",
    }

    def end_headers(self):
        # Kein Cache: nach jeder Änderung zeigt ein Reload den aktuellen Stand.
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
    raise SystemExit("Kein freier Port gefunden.")


def main():
    port = free_port(FIRST_PORT)
    handler = functools.partial(Handler, directory=str(ROOT))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    rel = (HERE / PAGE).relative_to(ROOT).as_posix()
    url = f"http://127.0.0.1:{port}/{rel}"
    print(f"Vortrag läuft auf {url}  (Beenden: Strg+C)")
    webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
