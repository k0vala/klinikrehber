#!/bin/sh
set -e
DATA_DIR="${KLINIK_DATA_DIR:-/data}"
mkdir -p "$DATA_DIR"
chown -R node:node "$DATA_DIR" 2>/dev/null || true
exec su-exec node "$@"
