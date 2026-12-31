#!/bin/sh
# Runs the PHP for real against a made-up API on this computer, if PHP is here.
# Usage: sh tests/seo.php.run.sh
if ! command -v php >/dev/null 2>&1; then
  echo "not run: no PHP"
  exit 0
fi
command -v node >/dev/null 2>&1 || { echo "not run: no node"; exit 0; }
exec node "$(dirname "$0")/seo.php.run.mjs"
