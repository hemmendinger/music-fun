#!/usr/bin/env python3
"""A small local web server for music-fun.

    python tools/serve.py          serves this project at http://127.0.0.1:8000/
    python tools/serve.py 8123     the same, on another port

With no port on the command line, the PORT environment variable is used if it
is set.

It differs from "python -m http.server" in two ways that matter here. The
browser is told never to keep old copies of the files, so a reload always
shows the latest code. And script files are always sent with a type that the
browser accepts for modules, whatever this computer's settings say.

It answers this computer only, never the network.
"""
import http.server
import os
import sys
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/plain; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
}


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **TYPES}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


class Server(http.server.ThreadingHTTPServer):
    # On Windows, address reuse would let two servers share one port without any error.
    allow_reuse_address = os.name != 'nt'
    daemon_threads = True


def make_server(port, handler=Handler):
    """A server for the project folder that only this computer can reach. Port 0 picks a free one."""
    return Server(('127.0.0.1', port), partial(handler, directory=str(ROOT)))


def main():
    # The port comes from the command line, or else from PORT, which is how a
    # program that starts this server (the Claude app's preview, for one) says
    # which port it has chosen. That lets several copies of the project each
    # run their own server at the same time.
    asked = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('PORT') or '8000'
    try:
        port = int(asked)
    except ValueError:
        print(f'The port must be a number, not "{asked}". For example: python tools/serve.py 8123')
        return 2
    try:
        server = make_server(port)
    except OSError as err:
        print(f'Could not use port {port}: {err}')
        print('Another server may already be running there. Stop it first, or pass another port number.')
        return 1
    print(f'music-fun is at http://127.0.0.1:{server.server_address[1]}/   (Ctrl-C stops the server)')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
