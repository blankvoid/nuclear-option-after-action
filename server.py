"""After Action: a replay screen for Nuclear Option's Tacview recordings.

Serves this folder, and lists (never changes) the .acmi recordings the game
writes, so you can pick one and replay it on the map.

    python server.py                 -> http://localhost:8790
    python server.py --open          -> and open it in the browser
    python server.py --port 9000
    python server.py --recordings "D:/Tacview"   (another folder; repeatable)
    python server.py --game "D:/Games/Nuclear Option"   (if it isn't in Steam's usual place)

It looks in the folders Nuclear Option uses by default, plus samples/ here.
Only the Python standard library is used (Python 3.7 or newer), and it only
answers to localhost, 127.0.0.1 or [::1].
"""
import argparse
import hashlib
import http.server
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
PLANS = os.path.join(HERE, 'plans')
PLAN_NAME = re.compile(r"[\w\- .,'()&]{1,80}\.plan\.json\Z")


def version():
    """The page's version, as its details for a bug report give it."""
    try:
        with open(os.path.join(HERE, 'js', 'app.js'), encoding='utf-8') as fh:
            return re.search(r"const VERSION = '([^']+)'", fh.read()).group(1)
    except (OSError, AttributeError):
        return 'unknown'


VERSION = version()   # as it was when this server started


def key_of(path):
    """A short name for a folder or file that stays its own, whatever else comes or goes."""
    return hashlib.sha1(os.path.normcase(os.path.abspath(path)).encode('utf-8', 'surrogatepass')).hexdigest()[:12]


def read_plan(full):
    try:
        with open(full, encoding='utf-8') as fh:
            p = json.load(fh)
    except (OSError, ValueError):
        return None
    return p if isinstance(p, dict) and isinstance(p.get('tokens'), list) and p.get('map') else None


def project_plans(folder=PLANS):
    """The plans in plans/ (or plans/demos/), for PLAN's list: each one's file, id,
    title, side, map, how many units and when it was last saved."""
    out = []
    try:
        names = sorted(os.listdir(folder))
    except OSError:
        return out
    for f in names:
        full = os.path.join(folder, f)
        if not PLAN_NAME.match(f) or not os.path.isfile(full):
            continue
        p = read_plan(full)
        if p is None:
            continue
        out.append({'file': f, 'id': str(p.get('id') or ''), 'title': str(p.get('title') or f), 'side': p.get('side') or None,
                    'map': p['map'], 'n': len(p['tokens']), 'modified': p.get('modified') or None})
    return out


def write_plan(name, body, renamed_from=''):
    """Save a plan to plans/NAME: written beside it first, then put in its place, so a
    plan is never left half-written. Not over a different plan of the same name.
    RENAMED_FROM: the plan's file before it was renamed, removed once the new one is written
    (only if it's the same plan)."""
    if not PLAN_NAME.match(name):
        return 400, {'error': 'not a plan file name'}
    try:
        p = json.loads(body.decode('utf-8'))
    except ValueError:
        return 400, {'error': 'not JSON'}
    if not isinstance(p, dict) or not isinstance(p.get('tokens'), list) or not p.get('map') or not p.get('id'):
        return 400, {'error': 'not a plan'}
    full = os.path.join(PLANS, name)
    was = read_plan(full) if os.path.exists(full) else None
    if was is not None and str(was.get('id')) != str(p['id']):
        return 409, {'error': 'another plan has that name'}
    os.makedirs(PLANS, exist_ok=True)
    tmp = full + '.tmp'
    with open(tmp, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(p, fh, indent=1, ensure_ascii=False)
    os.replace(tmp, full)
    old = os.path.join(PLANS, renamed_from) if renamed_from and renamed_from != name and PLAN_NAME.match(renamed_from) else None
    if old and os.path.isfile(old):
        o = read_plan(old)
        if o is not None and str(o.get('id')) == str(p['id']):
            os.remove(old)
    return 200, {'file': name}


def bin_plan(name):
    """A plan deleted in PLAN: moved to plans/deleted/, not gone."""
    full = os.path.join(PLANS, name)
    if not PLAN_NAME.match(name) or not os.path.isfile(full):
        return 404, {'error': 'not found'}
    bin_ = os.path.join(PLANS, 'deleted')
    os.makedirs(bin_, exist_ok=True)
    to, n = os.path.join(bin_, name), 2
    while os.path.exists(to):
        to = os.path.join(bin_, name[:-len('.plan.json')] + ' (' + str(n) + ').plan.json')
        n += 1
    os.replace(full, to)
    return 200, {'binned': os.path.basename(to)}


LOCAL_HOSTS = {'localhost', '127.0.0.1', '[::1]', '::1'}
EXTS = ('.acmi', '.txt.acmi', '.zip.acmi')


def host_name(h):
    h = (h or '').strip().lower()
    if h.startswith('['):
        return h[:h.find(']') + 1]
    return h.rsplit(':', 1)[0] if h.count(':') == 1 else h


STEAM_APP = '2168680'   # Nuclear Option's Steam app id


def steam_libraries():
    """Every Steam library folder: Windows (from the registry and the usual places), and
    Linux or a Steam Deck (native or Flatpak Steam)."""
    home = os.path.expanduser('~')
    roots = [r'C:\Program Files (x86)\Steam', r'C:\Program Files\Steam',
             os.path.join(home, '.steam', 'steam'), os.path.join(home, '.local', 'share', 'Steam'),
             os.path.join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'),
             os.path.join(home, 'Library', 'Application Support', 'Steam')]
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Valve\Steam') as k:
            roots.insert(0, winreg.QueryValueEx(k, 'SteamPath')[0])
    except (OSError, ImportError):
        pass
    libs = []
    for root in roots:
        if not os.path.isdir(root):
            continue
        libs.append(root)
        lib = os.path.join(root, 'steamapps', 'libraryfolders.vdf')
        if os.path.isfile(lib):
            with open(lib, encoding='utf-8', errors='replace') as f:
                libs += [p.replace('\\\\', '\\') for p in re.findall(r'"path"\s+"([^"]+)"', f.read())]
    seen, out = set(), []
    for l in libs:
        k = os.path.normcase(os.path.realpath(l))
        if k not in seen:
            seen.add(k)
            out.append(l)
    return out


def tacview_export_folder():
    """The folder Tacview itself exports to, if it's been set (Windows only)."""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Raia Software Inc.') as k:
            path = winreg.QueryValueEx(k, 'TacviewExportPath')[0]
            return path if isinstance(path, str) and path else None
    except (OSError, ImportError):
        return None


def default_folders():
    """Where Nuclear Option puts recordings when its export folder is left empty.

    The game first asks Tacview where its recordings go, then uses Documents\\Tacview,
    and failing that a Tacview folder beside its own saves. We look in all the likely
    places: in your Windows profile, or on Linux and the Steam Deck inside the game's
    Proton prefix."""
    homes = [os.path.expanduser('~')]
    for lib in steam_libraries():   # Proton keeps a Windows profile per game
        homes.append(os.path.join(lib, 'steamapps', 'compatdata', STEAM_APP, 'pfx', 'drive_c', 'users', 'steamuser'))
    tacview = tacview_export_folder()
    out = [tacview] if tacview else []
    for home in homes:
        game = os.path.join(home, 'AppData', 'LocalLow', 'Shockfront', 'NuclearOption')
        docs = [os.path.join(home, 'Documents'), os.path.join(home, 'OneDrive', 'Documents')]
        out += [os.path.join(game, 'Recordings'), os.path.join(game, 'Replays'), os.path.join(game, 'Tacview'), game]
        for d in docs:
            out += [os.path.join(d, 'Tacview'), os.path.join(d, 'Tacview', 'Recordings')]
    out.append(os.path.join(HERE, 'samples'))
    return out


def mission_roots():
    """Where custom missions may be: the game's own save folder (where its mission
    editor keeps them, one folder each) and its Steam Workshop downloads."""
    homes = [os.path.expanduser('~')]
    libs = steam_libraries()
    for lib in libs:
        homes.append(os.path.join(lib, 'steamapps', 'compatdata', STEAM_APP, 'pfx', 'drive_c', 'users', 'steamuser'))
    out = []
    for home in homes:
        game = os.path.join(home, 'AppData', 'LocalLow', 'Shockfront', 'NuclearOption')
        out += [(os.path.join(game, 'Missions'), 'mine'), (os.path.join(game, 'MissionFolders'), 'mine'), (os.path.join(game, 'CustomMissions'), 'mine')]
    for lib in libs:
        out.append((os.path.join(lib, 'steamapps', 'workshop', 'content', STEAM_APP), 'workshop'))
    return [(d, k) for d, k in out if os.path.isdir(d)]


_mission_cache = {}


def find_missions():
    """Every mission file under the roots: JSON the game's mission editor wrote
    (it has a JsonVersion). Read once per file and kept while it's unchanged."""
    found = []
    for root, kind in mission_roots():
        base = root.count(os.sep)
        for d, dirs, files in os.walk(root):
            if d.count(os.sep) - base >= 4:
                dirs[:] = []
            for f in files:
                if not f.lower().endswith('.json'):
                    continue
                full = os.path.join(d, f)
                try:
                    st = os.stat(full)
                except OSError:
                    continue
                if st.st_size > 20 * 1024 * 1024:
                    continue
                key = (full, st.st_mtime, st.st_size)
                ok = _mission_cache.get(key)
                if ok is None:
                    try:
                        with open(full, 'rb') as fh:
                            text = fh.read()
                        # what the list says of it: the map it's on ('' for the default one)
                        on = re.search(rb'"MapKey"\s*:\s*\{[^{}]*?"Path"\s*:\s*"([^"]*)"', text)
                        ok = {'map': on.group(1).decode('utf-8', 'replace') if on else ''} if b'"JsonVersion"' in text else False
                    except OSError:
                        ok = False
                    _mission_cache[key] = ok
                if ok:
                    name = os.path.splitext(f)[0]
                    if name.lower() in ('mission', 'missions'):
                        name = os.path.basename(d)   # a folder per mission: the folder names it
                    found.append({'name': name, 'kind': kind, 'path': full, 'modified': st.st_mtime, 'map': ok['map']})
    found.sort(key=lambda m: m['name'].lower())
    for m in found:
        m['id'] = key_of(m['path'])
    return found


def show_folder(path):
    """Open a folder in the computer's own file manager."""
    if os.name == 'nt':
        os.startfile(os.path.join(path, ''))   # (ending in a slash, it can only be a folder)
    else:
        subprocess.Popen(['open' if sys.platform == 'darwin' else 'xdg-open', path],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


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


def being_written(path):
    """Whether the game still has this recording open. While it does, Windows lets nobody
    else open the file to write: so we ask to, and never do. Elsewhere, and for anything
    that shares better than the game: whether it has just been written to."""
    try:
        if time.time() - os.stat(path).st_mtime < 5:
            return True
    except OSError:
        return False
    if os.name != 'nt':
        return False
    import ctypes
    from ctypes import wintypes
    k = ctypes.WinDLL('kernel32', use_last_error=True)
    k.CreateFileW.restype = wintypes.HANDLE
    k.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE]
    k.CloseHandle.argtypes = [wintypes.HANDLE]
    h = k.CreateFileW(path, 0x40000000, 7, None, 3, 0, None)   # to write, sharing everything, only if it's there
    if h == wintypes.HANDLE(-1).value:
        return ctypes.get_last_error() == 32   # someone has it, and isn't sharing
    k.CloseHandle(h)
    return False


def find_game(given=None):
    """The game's NuclearOption_Data folder: given, or in a Steam library."""
    cands = [given] if given else []
    cands += [os.path.join(l, 'steamapps', 'common', 'Nuclear Option') for l in steam_libraries()]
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
            for folder in self._folders():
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
                        unfinished = fn.lower().endswith('.tmp.acmi')
                        files.append({'id': '%s/%s' % (key_of(folder), fn), 'name': fn, 'folder': folder,
                                      'size': st.st_size, 'modified': st.st_mtime,
                                      'unfinished': unfinished, 'live': unfinished and being_written(full)})
            files.sort(key=lambda f: -f['modified'])
            fs = self._folders()
            return {'folders': fs, 'exists': [os.path.isdir(f) for f in fs], 'recordings': files}

        def _recording(self, ident, since=None):
            # Only a file the list gave out: its folder's key + bare file name.
            key, _, fn = ident.partition('/')
            folder = next((f for f in self._folders() if key_of(f) == key), None)
            if not folder or not fn or '/' in fn or '\\' in fn \
                    or fn.startswith('.') or not fn.lower().endswith(EXTS):
                return self._json(404, {'error': 'not found'})
            full = os.path.join(folder, fn)
            if not os.path.isfile(full):
                return self._json(404, {'error': 'not found'})
            if self.headers.get('Range'):   # just its ends, for the list (js/flights.js)
                return self._bytes(full)
            # in pieces: an unfinished recording of a long game is hundreds of MB.
            # Only as far as it was when asked (the game may still be writing it).
            # since: only what's been written after that many bytes, for following one live,
            # and whether there may be more (asked first: what's written as it closes counts).
            live = being_written(full) if since is not None else False
            try:
                f = open(full, 'rb')
            except OSError:   # the game has just zipped it up and removed it
                return self._json(404, {'error': 'not found'})
            with f:
                self._send_recording(f, since or 0, live)

        def _send_recording(self, f, since, live):
            n = max(0, os.fstat(f.fileno()).st_size - since)
            f.seek(since)
            self.send_response(200)
            self.send_header('X-Live', '1' if live else '0')
            self.send_header('Content-Type', 'application/octet-stream')
            self.send_header('Content-Length', str(n))
            self.end_headers()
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
            self._bytes(full, head)

        def _bytes(self, full, head=False):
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

        def do_POST(self):
            # Saving and deleting plans, and opening a mission's folder: only from the app's own page. A page elsewhere
            # can't send JSON here without asking first, which this server never allows,
            # and its Origin gives it away
            if self._refused():
                return
            origin = self.headers.get('Origin')
            if origin and host_name(urllib.parse.urlsplit(origin).netloc) not in LOCAL_HOSTS:
                return self._json(403, {'error': 'not from this app'})
            if (self.headers.get('Content-Type') or '').split(';')[0].strip() != 'application/json':
                return self._json(415, {'error': 'JSON only'})
            url = urllib.parse.urlsplit(self.path)
            name = (urllib.parse.parse_qs(url.query).get('file') or [''])[0]
            n = self.headers.get('Content-Length') or '0'
            if not n.isdigit():
                return self._json(400, {'error': 'bad length'})
            n = int(n)
            if n > 20 * 1024 * 1024:
                return self._json(413, {'error': 'too big'})
            body = self.rfile.read(n)
            try:
                if url.path == '/api/plan':
                    was = (urllib.parse.parse_qs(url.query).get('was') or [''])[0]
                    return self._json(*write_plan(name, body, was))
                if url.path == '/api/plan/delete':
                    return self._json(*bin_plan(name))
                if url.path == '/api/mission/folder':   # only of a mission the list gave out
                    i = (urllib.parse.parse_qs(url.query).get('id') or [''])[0]
                    m = next((m for m in find_missions() if m['id'] == i), None)
                    if not m:
                        return self._json(404, {'error': 'not found'})
                    show_folder(os.path.dirname(m['path']))
                    return self._json(200, {'opened': True})
            except (BrokenPipeError, ConnectionResetError):
                return
            except OSError as e:   # the disk's full, or the file's locked: the page keeps the plan and says so
                return self._json(500, {'error': e.strerror or 'could not write'})
            return self._json(404, {'error': 'not found'})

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
            if url.path == '/api/about':   # so a second copy started can tell whether it's this one
                return self._json(200, {'app': 'After Action', 'version': VERSION, 'folder': HERE})
            if url.path == '/api/recordings':
                return self._json(200, self._list())
            if url.path == '/api/recording':
                q = urllib.parse.parse_qs(url.query)
                since = (q.get('since') or [''])[0]
                return self._recording((q.get('id') or [''])[0], int(since) if re.fullmatch(r'[0-9]{1,15}', since) else None)
            if url.path == '/api/plans':   # the plans kept in the project's plans/ folder
                return self._json(200, {'plans': project_plans(), 'demos': project_plans(os.path.join(PLANS, 'demos'))})
            if url.path == '/api/missions':   # custom missions: the editor's and the Workshop's
                return self._json(200, {'missions': [{k: m[k] for k in ('id', 'name', 'kind', 'modified', 'map')} for m in find_missions()]})
            if url.path == '/api/mission':
                q = urllib.parse.parse_qs(url.query)
                i = (q.get('id') or [''])[0]
                m = next((m for m in find_missions() if m['id'] == i), None)
                if not m:   # only a file the list gave out
                    return self._json(404, {'error': 'not found'})
                try:
                    with open(m['path'], 'rb') as fh:
                        body = fh.read()
                except OSError:
                    return self._json(404, {'error': 'not found'})
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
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


def running_on(port):
    """What answers on this port, if it's an After Action: {'version', 'folder'} (both None
    for one from before 2026.12.23, which can't say). None if it's something else."""
    import urllib.request
    url = 'http://127.0.0.1:%d/api/' % port
    for path, key in (('about', 'folder'), ('recordings', 'recordings')):
        try:
            with urllib.request.urlopen(url + path, timeout=1.5) as r:
                a = json.loads(r.read().decode('utf-8'))
                if key in a:
                    return {'version': a.get('version'), 'folder': a.get('folder')}
        except Exception:
            pass
    return None


class Server(http.server.ThreadingHTTPServer):
    """Holds its port alone. Python's default lets a second copy share it on Windows
    (SO_REUSEADDR means that there), and then both answer, at random."""
    allow_reuse_address = os.name != 'nt'
    daemon_threads = True
    request_queue_size = 128   # (Python's five is fewer than the page asks for at once: those turned away try again half a second or more later)

    def server_bind(self):
        if os.name == 'nt':
            import socket
            self.socket.setsockopt(socket.SOL_SOCKET, getattr(socket, 'SO_EXCLUSIVEADDRUSE', -5), 1)
        super().server_bind()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--port', type=int, default=8790)
    ap.add_argument('--recordings', action='append', default=[], help='another folder of .acmi files')
    ap.add_argument('--open', action='store_true', help='open it in the browser')
    ap.add_argument('--game', help='the Nuclear Option folder, if Steam keeps it somewhere unusual')
    args = ap.parse_args()
    folders = args.recordings + default_folders()
    game = find_game(args.game)
    # Port taken? If it's this same After Action already running, use that one. If it's
    # another copy (an older download, say) or something else, try the next few: opening
    # that one would show the old version as if it were this.
    srv, port = None, args.port
    for port in range(args.port, args.port + 10):
        try:
            srv = Server(('127.0.0.1', port), make_handler(folders, game))
            break
        except OSError:
            pass
        on = running_on(port)
        if on and on['version'] == VERSION and os.path.normcase(on['folder'] or '') == os.path.normcase(HERE):
            url = 'http://localhost:%d/' % port
            print('After Action is already running on %s' % url)
            if args.open:
                webbrowser.open(url)
            return
        if on:
            print('Another copy of After Action%s is running on port %d%s.\n'
                  'Close its window and start this one again to have your settings here: they go with the port.'
                  % (' (version %s)' % on['version'] if on['version'] else ', an older one,', port, ', from ' + on['folder'] if on['folder'] else ''))
    if not srv:
        sys.exit('Ports %d to %d are all in use. Try --port.' % (args.port, args.port + 9))
    if port != args.port:
        print('Port %d is in use, so this is on %d.' % (args.port, port))
    url = 'http://localhost:%d/' % port
    print('After Action on %s  Ctrl+C to stop.' % url)
    print('Game files: %s' % (game or 'not found: use --game "<the Nuclear Option folder>", or Choose game folder in the page'))
    if args.open:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
