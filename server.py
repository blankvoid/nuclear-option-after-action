"""After Action: a replay screen for Nuclear Option's Tacview recordings.

Serves this folder, and lists (never changes) the .acmi recordings the game
writes, so you can pick one and replay it on the map.

    python server.py                 -> http://localhost:8790
    python server.py --open          -> and open it in the browser
    python server.py --port 9000
    python server.py --recordings "D:/Tacview"   (another folder; repeatable)
    python server.py --game "D:/Games/Nuclear Option"   (if it isn't in Steam's usual place)

It looks in the folders Nuclear Option uses by default, plus samples/ here.
Only the Python standard library is used, and it only answers to localhost,
127.0.0.1 or [::1].
"""
import argparse
import http.server
import json
import os
import re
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


def find_game(given=None):
    """The game's NuclearOption_Data folder: given, or in a Steam library."""
    cands = [given] if given else []
    roots = [r'C:\Program Files (x86)\Steam', r'C:\Program Files\Steam']
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Valve\Steam') as k:
            roots.insert(0, winreg.QueryValueEx(k, 'SteamPath')[0])
    except OSError:
        pass
    for root in roots:
        lib = os.path.join(root, 'steamapps', 'libraryfolders.vdf')
        libs = [root]
        if os.path.isfile(lib):
            with open(lib, encoding='utf-8', errors='replace') as f:
                libs += [p.replace('\\\\', '\\') for p in re.findall(r'"path"\s+"([^"]+)"', f.read())]
        cands += [os.path.join(l, 'steamapps', 'common', 'Nuclear Option') for l in libs]
    for c in cands:
        d = os.path.join(c, 'NuclearOption_Data')
        if os.path.isdir(d):
            return os.path.realpath(d)
    return None


def game_file_ok(fn):
    """Only the game's own data files, by bare name: never anything else on the disk."""
    f = fn.lower()
    return not any(c in fn for c in '/\\:') and not f.startswith('.') and (
        f.endswith(('.assets', '.ress', '.resource')) or f.startswith('level') or f.startswith('globalgamemanagers'))


def make_handler(folders, game=None):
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
                    if fn.lower().endswith(EXTS) and os.path.isfile(full):
                        st = os.stat(full)
                        # .tmp.acmi: the game writes the recording here as it goes and
                        # only zips it up when the game ends properly. Quit hard (or
                        # still playing) and this is all there is: plain text, cut
                        # off at the last line written, but readable.
                        files.append({'id': '%d/%s' % (i, fn), 'name': fn, 'folder': folder,
                                      'size': st.st_size, 'modified': st.st_mtime,
                                      'unfinished': fn.lower().endswith('.tmp.acmi')})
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
            # in pieces: an unfinished recording of a long game is hundreds of MB.
            # Only as far as it was when asked (the game may still be writing it).
            n = os.path.getsize(full)
            self.send_response(200)
            self.send_header('Content-Type', 'application/octet-stream')
            self.send_header('Content-Length', str(n))
            self.end_headers()
            with open(full, 'rb') as f:
                left = n
                while left > 0:
                    chunk = f.read(min(left, 4 << 20))
                    if not chunk:
                        break
                    try:
                        self.wfile.write(chunk)
                    except (BrokenPipeError, ConnectionResetError):
                        return
                    left -= len(chunk)

        def _game(self, fn, head=False):
            # Byte ranges of the game's data files, so the page can read textures
            # out of your copy of the game the same way it would from a folder you pick.
            full = os.path.join(game or '', fn)
            if not game or not game_file_ok(fn) or not os.path.isfile(full):
                return self._json(404, {'error': 'not found'})
            size = os.path.getsize(full)
            start, end = 0, size - 1
            # One range, as the page asks: "bytes=a-b", "bytes=a-" or the last n, "bytes=-n".
            # Anything else gets the whole file, as HTTP allows.
            m = re.fullmatch(r'bytes=(\d*)-(\d*)', self.headers.get('Range', '').strip())
            rng = bool(m and (m.group(1) or m.group(2)))
            if rng:
                a, b = m.group(1), m.group(2)
                if a:
                    start, end = int(a), min(int(b), size - 1) if b else size - 1
                else:
                    start = max(0, size - int(b))
                if start >= size or end < start:
                    self.send_response(416)
                    self.send_header('Content-Range', 'bytes */%d' % size)
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
            n = end - start + 1
            self.send_response(206 if rng else 200)
            self.send_header('Content-Type', 'application/octet-stream')
            self.send_header('Accept-Ranges', 'bytes')
            self.send_header('Content-Length', str(n))
            if rng:
                self.send_header('Content-Range', 'bytes %d-%d/%d' % (start, end, size))
            self.end_headers()
            if head:
                return
            with open(full, 'rb') as f:
                f.seek(start)
                left = n
                while left > 0:
                    chunk = f.read(min(left, 1 << 20))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)

        def _refused(self):
            # Refuse other host names, so a web page can't reach this server by pointing
            # a domain of its own at this computer; and never serve the tools, git or
            # other dot folders, however the path is spelled (%2e, capitals, backslashes).
            if host_name(self.headers.get('Host')) not in LOCAL_HOSTS:
                self._json(403, {'error': 'localhost only'})
                return True
            path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path).replace('\\', '/').lower()
            if path.startswith(('/tools/', '/terrain-src/', '/terrain/')) or '/.' in path:
                self._json(404, {'error': 'not found'})
                return True
            return False

        def do_HEAD(self):
            if self._refused():
                return
            url = urllib.parse.urlsplit(self.path)
            if url.path.startswith('/game/'):
                return self._game(urllib.parse.unquote(url.path[6:]), head=True)
            return super().do_HEAD()

        def do_GET(self):
            if self._refused():
                return
            url = urllib.parse.urlsplit(self.path)
            if url.path == '/api/recordings':
                return self._json(200, self._list())
            if url.path == '/api/recording':
                q = urllib.parse.parse_qs(url.query)
                return self._recording((q.get('id') or [''])[0])
            if url.path == '/api/game':
                files = []
                for f in sorted(os.listdir(game)) if game else []:
                    full = os.path.join(game, f)
                    if game_file_ok(f) and os.path.isfile(full):
                        st = os.stat(full)
                        files.append({'name': f, 'size': st.st_size, 'mtime': st.st_mtime})
                return self._json(200, {'found': bool(game), 'files': files})
            if url.path.startswith('/game/'):
                return self._game(urllib.parse.unquote(url.path[6:]))
            return super().do_GET()

    return Handler


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--port', type=int, default=8790)
    ap.add_argument('--recordings', action='append', default=[], help='another folder of .acmi files')
    ap.add_argument('--open', action='store_true', help='open it in the browser')
    ap.add_argument('--game', help='the Nuclear Option folder, if Steam keeps it somewhere unusual')
    args = ap.parse_args()
    folders = args.recordings + default_folders()
    game = find_game(args.game)
    try:
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', args.port), make_handler(folders, game))
    except OSError:
        sys.exit('Port %d is in use. Is it already running? Try --port.' % args.port)
    url = 'http://localhost:%d/' % args.port
    print('After Action on %s  Ctrl+C to stop.' % url)
    print('Game files: %s' % (game or 'not found (terrain needs --game)'))
    if args.open:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
