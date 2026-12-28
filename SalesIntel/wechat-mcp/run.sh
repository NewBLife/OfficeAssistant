#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
if [ -f .env ]; then
  exec node --env-file=.env server.mjs "$@"
fi
exec node server.mjs "$@"
