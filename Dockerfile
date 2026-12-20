# AI Builders / Koyeb: one process, one port, ~256MB at runtime.
# CAPACITOR=1 静态导出到 out/；构建时挪开 API 路由（见 scripts/with-static-export.mjs web）。
# 挪目录须能在 Docker overlayfs 上完成（rename 失败时复制后删除）。
# 不要用 next start。案例馆投票 API 见 Dockerfile.gallery。

FROM node:22-bookworm-slim AS build

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

# package.json depends on file:plugins/silent-friend-local-llm
COPY package.json package-lock.json ./
COPY plugins/silent-friend-local-llm ./plugins/silent-friend-local-llm

RUN npm ci --no-audit --no-fund

COPY . .

RUN node scripts/with-static-export.mjs web \
  && test -f out/index.html \
  && test -f out/ort/ort-wasm-simd-threaded.wasm

FROM nginx:1.27-alpine

RUN sed -i 's/^worker_processes .*/worker_processes 1;/' /etc/nginx/nginx.conf \
  && rm -f /etc/nginx/conf.d/default.conf \
  && grep -q 'application/wasm' /etc/nginx/mime.types \
  && grep -q 'application/javascript' /etc/nginx/mime.types \
  && awk '/application\/javascript/ && !done { print; print "    text/javascript                              mjs;"; done=1; next } { print }' /etc/nginx/mime.types > /tmp/mime.types \
  && mv /tmp/mime.types /etc/nginx/mime.types \
  && printf '%b\n' \
    'server {' \
    '    listen 0.0.0.0:__PORT__;' \
    '    server_name _;' \
    '    root /usr/share/nginx/html;' \
    '    index index.html;' \
    '    absolute_redirect off;' \
    '    port_in_redirect off;' \
    '    gzip on;' \
    '    gzip_types text/plain text/css application/javascript text/javascript application/json image/svg+xml;' \
    '    add_header Cross-Origin-Opener-Policy "same-origin" always;' \
    '    add_header Cross-Origin-Embedder-Policy "require-corp" always;' \
    '    error_page 404 /404.html;' \
    '    location / {' \
    '        try_files \044uri \044uri/ =404;' \
    '    }' \
    '}' \
    > /etc/nginx/ai-builders.conf.template

COPY --from=build /app/out /usr/share/nginx/html

EXPOSE 8000

ENTRYPOINT []
CMD sh -c "sed \"s/__PORT__/\${PORT:-8000}/g\" /etc/nginx/ai-builders.conf.template > /etc/nginx/conf.d/default.conf && exec nginx -g 'daemon off;'"
