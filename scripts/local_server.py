import http.server
import os
import sys
import threading
import webbrowser
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
CANDIDATE_PORTS = [5502, 5503, 5505, 5506, 5507, 5508, 5509, 5510, 8080, 8081, 8888, 0]


class BiaHoiRequestHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.html': 'text/html; charset=utf-8',
        '.htm': 'text/html; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.ico': 'image/x-icon',
        '.woff2': 'font/woff2',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


class ReusableThreadingServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def bind_server():
    last_err = None
    for port in CANDIDATE_PORTS:
        try:
            return ReusableThreadingServer(('127.0.0.1', port), BiaHoiRequestHandler)
        except OSError as exc:
            last_err = exc
    raise RuntimeError(f'Khong the mo cong localhost nao: {last_err}')


def main():
    os.chdir(ROOT_DIR)
    no_browser = '--no-browser' in sys.argv
    server = bind_server()
    actual_port = server.server_address[1]
    url = f'http://localhost:{actual_port}'

    print('========================================================', flush=True)
    print(f'  BIA HOI POS - DANG CHAY TAI {url}', flush=True)
    print(f'  Thu muc goc: {ROOT_DIR}', flush=True)
    print('  Nhan Ctrl+C hoac dong cua so nay de tat server.', flush=True)
    print('========================================================', flush=True)

    if not no_browser:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\n[INFO] Dang tat may chu...', flush=True)
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
