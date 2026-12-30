#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
node -e 'const [major,minor]=process.versions.node.split(".").map(Number); if (major<22 || (major===22 && minor<13)) throw Error("Node.js 22.13+ required")'
npm ci --ignore-scripts --omit=dev --no-audit --no-fund
if [ ! -e .env ]; then cp .env.example .env; fi
chmod 600 .env
chmod 700 run.sh
npm test
