"""Write an old recording out again as the game would write it now, to try following one live.

    python tools/play_live.py "D:/Tacview/some.zip.acmi" --into "D:/scratch" --at 300 --stop 420

Everything up to --at seconds in is written at once, the rest as it happened (--speed times as
fast) up to --stop, into a .tmp.acmi held open the way the game holds it. Then it's zipped and
the .tmp.acmi removed, as the game does. Start the server with --recordings on the same folder.
"""
import argparse
import os
import time
import zipfile


def open_as_the_game_does(path):
    """For writing, letting others read it but not write."""
    if os.name != 'nt':
        return open(path, 'wb')
    import ctypes
    import msvcrt
    from ctypes import wintypes
    k = ctypes.WinDLL('kernel32', use_last_error=True)
    k.CreateFileW.restype = wintypes.HANDLE
    k.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE]
    h = k.CreateFileW(path, 0x40000000, 1, None, 2, 0, None)
    if h == wintypes.HANDLE(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    return os.fdopen(msvcrt.open_osfhandle(h, os.O_WRONLY | os.O_BINARY), 'wb')


def lines_of(path):
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z, z.open(z.namelist()[0]) as f:
            yield from f
    else:
        with open(path, 'rb') as f:
            yield from f


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('recording')
    ap.add_argument('--into', required=True, help='the folder to write it in')
    ap.add_argument('--at', type=float, default=0, help='start this many seconds in')
    ap.add_argument('--stop', type=float, default=float('inf'), help='and end this many seconds in')
    ap.add_argument('--speed', type=float, default=1)
    ap.add_argument('--keep', action='store_true', help='leave the .tmp.acmi, as a crash would')
    a = ap.parse_args()
    os.makedirs(a.into, exist_ok=True)
    base = os.path.join(a.into, time.strftime('Tacview-%Y%m%d-%H%M%S-NuclearOption-Live test'))
    first = began = None
    with open_as_the_game_does(base + '.tmp.acmi') as out:
        for line in lines_of(a.recording):
            if line.startswith(b'#'):
                t = float(line[1:])
                first = t if first is None else first
                if t - first > a.stop:
                    break
                if t - first > a.at:
                    began = began or time.monotonic()
                    wait = (t - first - a.at) / a.speed - (time.monotonic() - began)
                    if wait > 0:
                        out.flush()
                        time.sleep(wait)
            out.write(line)
    if a.keep:
        return
    with zipfile.ZipFile(base + '.part', 'w', zipfile.ZIP_DEFLATED) as z:
        z.write(base + '.tmp.acmi', os.path.basename(base) + '.acmi')
    os.replace(base + '.part', base + '.zip.acmi')
    os.remove(base + '.tmp.acmi')


if __name__ == '__main__':
    main()
