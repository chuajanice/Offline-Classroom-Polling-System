#!/bin/sh
# Runs every time the app container starts.
set -e

echo "Applying database migrations..."
npx prisma migrate deploy

echo "Starting Pollify (HTTPS) on port ${PORT:-3000}..."
exec node server.mjs
