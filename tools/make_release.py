"""Packs After Action for Windows with its own Python, so there's nothing to install.

    python tools/make_release.py                    fetches Python from python.org
    python tools/make_release.py --python-zip FILE  uses one you already have

Writes dist/after-action-<version>-windows.zip: what git tracks (so none of your plans or
recordings) and python.org's embeddable Python in python/, which start.bat looks for first.
"""
import argparse
import hashlib
import io
import os
import re
import subprocess
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# The Python packed with it, and what python.org says its package's SHA-256 is (in
# https://www.python.org/ftp/python/<version>/windows-<version>.json): change both together
PYTHON = '3.14.11'
SHA256 = '516a66eb4ac3e0ae7d3ec16ae637f7857b4e7e50bfd7655a66a3c483cfbc8c47'
LEAVE = ('.github/', 'tools/', 'tests/', '.gitignore', '.gitattributes', '.nojekyll', 'CNAME', 'start.sh')


def version():
    with open(os.path.join(ROOT, 'js', 'app.js'), encoding='utf-8') as f:
        return re.search(r"const VERSION = '([^']+)'", f.read()).group(1)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--python-zip', help="python.org's embeddable package for 64-bit Windows")
    ap.add_argument('--python-version', default=PYTHON)
    ap.add_argument('--sha256', default=SHA256, help='what the package should come to, for another version')
    args = ap.parse_args()
    if args.python_zip:
        with open(args.python_zip, 'rb') as f:
            py = f.read()
    else:
        url = 'https://www.python.org/ftp/python/{0}/python-{0}-embeddable-amd64.zip'.format(args.python_version)
        print('Fetching', url)
        with urllib.request.urlopen(url, timeout=60) as r:
            py = r.read()
    got = hashlib.sha256(py).hexdigest()
    print('Python package: %.1f MB, SHA-256 %s' % (len(py) / 1048576, got))
    if got != args.sha256.lower():
        raise SystemExit("That isn't the package expected (%s): nothing packed." % args.sha256)
    pz = zipfile.ZipFile(io.BytesIO(py))
    if 'python.exe' not in pz.namelist():
        raise SystemExit("That isn't an embeddable Python: there's no python.exe at its top.")

    tracked = subprocess.run(['git', 'ls-files', '-z'], cwd=ROOT, stdout=subprocess.PIPE, check=True).stdout.decode('utf-8').split('\0')
    top = 'after-action-' + version()
    os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
    out = os.path.join(ROOT, 'dist', top + '-windows.zip')
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for f in tracked:
            if not f or f.startswith(LEAVE):
                continue
            with open(os.path.join(ROOT, f), 'rb') as fh:
                data = fh.read()
            if f.endswith('.bat'):   # (cmd wants Windows line ends, wherever this is run)
                data = data.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
            z.writestr(top + '/' + f, data)
        for n in pz.namelist():
            if not n.endswith('/'):
                z.writestr(top + '/python/' + n, pz.read(n))
    print('Wrote %s, %.1f MB' % (os.path.relpath(out, ROOT), os.path.getsize(out) / 1048576))


if __name__ == '__main__':
    main()
