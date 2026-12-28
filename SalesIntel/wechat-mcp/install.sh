#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
node -e 'if (+process.versions.node.split(".")[0]<22) throw Error("Node.js 22+ required")'
npm ci --ignore-scripts --omit=dev --no-audit --no-fund
if [ ! -e .env ]; then cp .env.example .env; fi
chmod 600 .env
chmod 700 run.sh
npm test
