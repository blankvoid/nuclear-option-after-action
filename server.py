"""After Action: a replay screen for Nuclear Option's Tacview recordings.

Serves this folder, and lists (never changes) the .acmi recordings the game
writes, so you can pick one and replay it on the map.

    python server.py                 -> http://localhost:8790
    python server.py --open          -> and open it in the browser
    python server.py --port 9000
    python server.py --recordings "D:/Tacview"   (another folder; repeatable)

It looks in the folders Nuclear Option uses by default, plus samples/ here.
Only the Python standard library is used, and it only answers to localhost,
127.0.0.1 or [::1].
"""
import argparse
import http.server
import json
import os
import sys
import urllib.parse
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
LOCAL_HOSTS = {'localhost', '127.0.0.1', '[::1]', '::1'}
EXTS = ('.acmi', '.txt.acmi', '.zip.acmi')


def host_name(h):
    h = (h or '').strip().lower()
    if h.startswith('['):
        return h[:h.find(']') + 1]
    return h.rsplit(':', 1)[0] if h.count(':') == 1 else h


def default_folders():
    """Where Nuclear Option puts recordings when its export folder is left empty.

    The game first asks Tacview where its recordings go, then falls back to a
    Recordings folder of its own. We look in all the likely places."""
    home = os.path.expanduser('~')
    game = os.path.join(home, 'AppData', 'LocalLow', 'Shockfront', 'NuclearOption')
    docs = [os.path.join(home, 'Documents'), os.path.join(home, 'OneDrive', 'Documents')]
    out = [os.path.join(game, 'Recordings'), os.path.join(game, 'Replays'), game]
    for d in docs:
        out += [os.path.join(d, 'Tacview'), os.path.join(d, 'Tacview', 'Recordings')]
    out.append(os.path.join(HERE, 'samples'))
    return out


def custom_export_folder():
    """The export folder chosen in the game's TACVIEW settings, if any (Windows only)."""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Shockfront\NuclearOption') as k:
            i = 0
            while True:
                name, value, _ = winreg.EnumValue(k, i)
                i += 1
                if name.startswith('TacviewCustomExportPath') and isinstance(value, bytes):
                    path = value.rstrip(b'\0').decode('utf-8', 'replace').strip()
                    return path or None
    except OSError:
        return None


def make_handler(folders):
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=HERE, **kw)

        def end_headers(self):
            self.send_header('Cache-Control', 'no-cache')
            super().end_headers()

        def log_message(self, fmt, *args):
            pass

        def _json(self, code, obj):
            body = json.dumps(obj).encode('utf-8')
            self.send_response(code)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _folders(self):
            extra = custom_export_folder()
            fs = ([extra] if extra else []) + folders
            seen, out = set(), []
            for f in fs:
                r = os.path.realpath(f)
                if r not in seen:
                    seen.add(r)
                    out.append(r)
            return out

        def _list(self):
            files = []
            for i, folder in enumerate(self._folders()):
                if not os.path.isdir(folder):
                    continue
                for fn in os.listdir(folder):
                    full = os.path.join(folder, fn)
                    if fn.lower().endswith(EXTS) and not fn.lower().endswith('.tmp.acmi') and os.path.isfile(full):
                        st = os.stat(full)
                        files.append({'id': '%d/%s' % (i, fn), 'name': fn, 'folder': folder,
                                      'size': st.st_size, 'modified': st.st_mtime})
            files.sort(key=lambda f: -f['modified'])
            return {'folders': self._folders(), 'recordings': files}

        def _recording(self, ident):
            # Only a file the list gave out: folder index + bare file name.
            idx, _, fn = ident.partition('/')
            fs = self._folders()
            if not idx.isdigit() or int(idx) >= len(fs) or not fn or '/' in fn or '\\' in fn \
                    or fn.startswith('.') or not fn.lower().endswith(EXTS):
                return self._json(404, {'error': 'not found'})
            full = os.path.join(fs[int(idx)], fn)
            if not os.path.isfile(full):
                return self._json(404, {'error': 'not found'})
            with open(full, 'rb') as f:
                body = f.read()
            self.send_response(200)
            self.send_header('Content-Type', 'application/octet-stream')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            # Refuse other host names, so a web page can't reach this server
            # by pointing a domain of its own at this computer.
            if host_name(self.headers.get('Host')) not in LOCAL_HOSTS:
                return self._json(403, {'error': 'localhost only'})
            url = urllib.parse.urlsplit(self.path)
            if url.path == '/api/recordings':
                return self._json(200, self._list())
            if url.path == '/api/recording':
                q = urllib.parse.parse_qs(url.query)
                return self._recording((q.get('id') or [''])[0])
            if url.path.startswith(('/tools/', '/terrain-src/')) or '/.' in url.path:
                return self._json(404, {'error': 'not found'})
            return super().do_GET()

    return Handler


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--port', type=int, default=8790)
    ap.add_argument('--recordings', action='append', default=[], help='another folder of .acmi files')
    ap.add_argument('--open', action='store_true', help='open it in the browser')
    args = ap.parse_args()
    folders = args.recordings + default_folders()
    try:
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', args.port), make_handler(folders))
    except OSError:
        sys.exit('Port %d is in use. Is it already running? Try --port.' % args.port)
    url = 'http://localhost:%d/' % args.port
    print('After Action on %s  Ctrl+C to stop.' % url)
    if args.open:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
