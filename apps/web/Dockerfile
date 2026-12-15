# syntax=docker/dockerfile:1
# BixyShop web: Vite production build served by unprivileged nginx (port 8080), /api proxied to `api`.
# Build from the repo root: docker build -f apps/web/Dockerfile .
# The build imports bixyshop-design-handoff/bixy-design/design-system through the @design alias,
# so that folder must be in the context (.dockerignore keeps only it from the handoff).

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN npm ci -w @bixyshop/web && npm cache clean --force
COPY packages/shared packages/shared
COPY bixyshop-design-handoff/bixy-design/design-system bixyshop-design-handoff/bixy-design/design-system
COPY apps/web apps/web
# production (default) drops fixtures and the gallery; staging keeps them (see docker-compose.coolify.yaml).
ARG WEB_BUILD_MODE=production
RUN if [ "$WEB_BUILD_MODE" = "staging" ]; then npm run build:staging -w @bixyshop/web; else npm run build -w @bixyshop/web; fi
# CSP: allow exactly the inline scripts that ended up in index.html (the pre-paint theme script) by hash.
COPY apps/web/nginx.conf /tmp/nginx.conf
RUN node -e "const fs=require('fs'),c=require('crypto');const h=fs.readFileSync('apps/web/dist/index.html','utf8');const s=[...h.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m=>\"'sha256-\"+c.createHash('sha256').update(m[1]).digest('base64')+\"'\");const t=fs.readFileSync('/tmp/nginx.conf','utf8');if(!t.includes('__INLINE_SCRIPT_HASHES__'))process.exit(1);fs.writeFileSync('/tmp/nginx.conf',t.replaceAll('__INLINE_SCRIPT_HASHES__',s.join(' ')));console.log('CSP script hashes:',s.join(' ')||'(none)')"

FROM nginxinc/nginx-unprivileged:1.28-alpine
# Template: the image entrypoint writes conf.d/default.conf from it, substituting only REAL_IP_FROM (F-15).
ENV REAL_IP_FROM=127.0.0.1/32 NGINX_ENVSUBST_FILTER=^REAL_IP_FROM$
COPY --from=build /tmp/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
