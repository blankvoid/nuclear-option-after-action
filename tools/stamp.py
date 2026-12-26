"""Stamp the page's scripts and styles with what's in them, before publishing.

A website's files are each kept by the browser for a while (ten minutes, on GitHub Pages), so
just after an update a page could get some of the old and some of the new, and not start.
With ?v=... on the end of every address, which changes when any of them does, it's one
version or the other. Run it after changing any of them: python tools/stamp.py
(tests/test_server.py says if it's been forgotten.)
"""
import hashlib
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TAG = re.compile(r'(<(?:script src|link rel="stylesheet" href)=")(?!vendor/)([^"?]+)(?:\?v=\w+)?(")')
LATER = ['looks/carcosa.js', 'looks/carcosa.css']   # fetched by sign.js, with its own stamp


def stamped(page):
    """index.html's text, with the right stamp."""
    h = hashlib.sha1()
    for name in [m.group(2) for m in TAG.finditer(page)] + LATER:
        with open(os.path.join(ROOT, name), 'rb') as f:
            h.update(name.encode() + b'\0' + f.read().replace(b'\r\n', b'\n') + b'\0')
    return TAG.sub(lambda m: m.group(1) + m.group(2) + '?v=' + h.hexdigest()[:10] + m.group(3), page)


if __name__ == '__main__':
    path = os.path.join(ROOT, 'index.html')
    with open(path, encoding='utf-8', newline='') as f:
        old = f.read()
    new = stamped(old)
    if new != old:
        with open(path, 'w', encoding='utf-8', newline='') as f:
            f.write(new)
    print('Stamped.' if new != old else 'Already right.')
