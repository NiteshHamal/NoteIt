# Stage 1: build the React app
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Stage 2: Caddy serves the static files, obtains the HTTPS certificate and forwards /api to Laravel
FROM caddy:2-alpine
# Copying drops the file capability on the binary, so it can start with every Linux capability removed
RUN cp /usr/bin/caddy /usr/local/bin/caddy-server
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
USER 1000
EXPOSE 8080 8443
CMD ["caddy-server", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
