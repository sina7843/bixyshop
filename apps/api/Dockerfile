# syntax=docker/dockerfile:1
# BixyShop API. Build from the repo root: docker build -f apps/api/Dockerfile .
# Runs TypeScript through tsx (no emit step), same as `npm start`. The image also runs migrations
# (compose service `migrate`) and the admin provisioning command.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci -w @bixyshop/api --omit=dev --ignore-scripts && npm cache clean --force

FROM node:24-alpine
# Fail closed when run bare: production config refuses mock SMS and placeholder secrets.
# compose.yaml sets NODE_ENV explicitly.
ENV NODE_ENV=production TZ=Asia/Tehran HOST=0.0.0.0 PORT=4100
WORKDIR /app
# root + any workspace-nested node_modules and the workspace package.json files
COPY --from=deps /app ./
COPY packages/shared packages/shared
COPY apps/api apps/api
WORKDIR /app/apps/api
USER node
EXPOSE 4100
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=6 \
  CMD wget -qO- http://127.0.0.1:4100/api/health/live || exit 1
CMD ["node", "--import", "tsx", "src/server.ts"]
