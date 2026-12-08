# syntax=docker/dockerfile:1.7
#
# NoteIt — production image
#   Stage 1 (vendor):  PHP dependencies, no dev packages
#   Stage 2 (runtime): php-fpm + nginx under supervisord, non-root, port 8080
#
# The web client is plain CSS/JS in public/, so there is no asset build stage.
#
ARG PHP_VERSION=8.4

############################
# Stage 1 — Composer deps
############################
FROM composer:2 AS vendor
WORKDIR /app

COPY composer.json composer.lock ./
RUN composer install \
        --no-dev --no-scripts --no-autoloader --no-interaction --prefer-dist \
        --ignore-platform-req=ext-*

COPY . .
RUN composer dump-autoload --no-dev --optimize --classmap-authoritative --no-scripts

############################
# Stage 2 — Runtime
############################
FROM php:${PHP_VERSION}-fpm-alpine AS runtime

LABEL org.opencontainers.image.title="noteit" \
      org.opencontainers.image.description="NoteIt: notes, to-dos and calendar (Laravel REST API + web client)" \
      org.opencontainers.image.licenses="MIT"

COPY --from=mlocati/php-extension-installer:2 /usr/bin/install-php-extensions /usr/local/bin/
RUN install-php-extensions pdo_mysql intl opcache pcntl \
    && apk add --no-cache nginx supervisor curl tini \
    && rm -rf /var/cache/apk/*

COPY docker/php/php.ini        /usr/local/etc/php/conf.d/zz-app.ini
COPY docker/php/www.conf       /usr/local/etc/php-fpm.d/zz-www.conf
COPY docker/nginx/nginx.conf   /etc/nginx/nginx.conf
COPY docker/supervisord.conf   /etc/supervisord.conf
COPY --chmod=0755 docker/entrypoint.sh /usr/local/bin/entrypoint

WORKDIR /var/www/html

COPY --chown=www-data:www-data . .
COPY --chown=www-data:www-data --from=vendor /app/vendor ./vendor

RUN mkdir -p storage/framework/cache/data storage/framework/sessions storage/framework/views \
             storage/logs bootstrap/cache /tmp/nginx \
    && chown -R www-data:www-data storage bootstrap/cache /tmp/nginx /var/lib/nginx /var/log/nginx

ENV APP_ENV=production \
    APP_DEBUG=false \
    LOG_CHANNEL=stderr

USER www-data
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/up || exit 1

ENTRYPOINT ["/sbin/tini", "--", "entrypoint"]
CMD ["supervisord", "-c", "/etc/supervisord.conf"]
