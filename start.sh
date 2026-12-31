#!/bin/sh
# Starts OpenServiceBay on macOS and Linux. The first start makes a private Python folder (.venv) here and installs one package.
cd "$(dirname "$0")" || exit 1
ok='import sys; sys.exit(sys.version_info < (3, 9))'
if ! .venv/bin/python -c "$ok" 2>/dev/null; then
  py=
  for p in python3 python; do
    if "$p" -c "$ok" 2>/dev/null; then py=$p; break; fi
  done
  if [ -z "$py" ]; then
    echo "OpenServiceBay needs Python 3.9 or newer, and it was not found on this computer."
    echo "Get it from https://www.python.org/downloads/ and run this again."
    exit 1
  fi
  echo "First start: preparing. This can take a minute."
  if ! "$py" -m venv --clear .venv; then
    echo "Could not make the .venv folder. On Debian or Ubuntu run: sudo apt install python3-venv"
    exit 1
  fi
fi
if ! .venv/bin/python -c "import cryptography" 2>/dev/null; then
  if ! .venv/bin/python -m pip install --quiet --disable-pip-version-check -r requirements.txt; then
    echo "Could not install the package that locks customer data. Check the internet connection and run this again."
    exit 1
  fi
fi
exec .venv/bin/python server.py "$@"
