# 寂静的朋友：Node 完整应用（写下、案例提交审核、列表与投票）。
# AI Builders / Koyeb：单进程、监听 PORT（默认 8000）、约 256MB RAM。
# 持久数据：运行时设置 DATABASE_URL（外部 Postgres）。未设置时用 data/cases.sqlite。
# PGlite 会超出约 256MB 内存。容器盘是临时的，重新部署或实例迁移后数据会丢。

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY plugins ./plugins
RUN npm ci --no-audit --no-fund

FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=8000
ENV NODE_OPTIONS=--max-old-space-size=192
COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/migrations ./migrations
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/cursor ./cursor
RUN npm prune --omit=dev --no-audit --no-fund
EXPOSE 8000
CMD ["sh", "-c", "node scripts/migrate.mjs && ./node_modules/.bin/next start --hostname 0.0.0.0 --port ${PORT:-8000}"]
