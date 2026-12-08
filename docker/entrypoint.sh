#!/bin/sh
# Container entrypoint: warms Laravel caches from the runtime environment, optionally migrates
# (and seeds the demo user), then execs CMD.
set -eu

cd /var/www/html

if [ -z "${APP_KEY:-}" ]; then
    echo "[entrypoint] ERROR: APP_KEY is not set. Generate one with: php artisan key:generate --show" >&2
    exit 1
fi

# Caches are built at start-up (not build time) so they reflect the injected environment.
php artisan optimize --quiet

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
    echo "[entrypoint] Running database migrations..."
    php artisan migrate --force
fi

if [ "${SEED_DEMO_USER:-false}" = "true" ]; then
    echo "[entrypoint] Seeding demo data..."
    php artisan db:seed --force
fi

exec "$@"
