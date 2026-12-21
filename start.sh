#!/bin/sh
# After Action: start it and open it in your browser (Linux, Steam Deck, macOS).
# Needs Python 3.7 or newer.
cd "$(dirname "$0")" || exit 1
exec python3 server.py --open "$@"
