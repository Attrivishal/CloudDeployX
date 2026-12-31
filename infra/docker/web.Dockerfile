# Multi-stage production Dockerfile for RoleReady Web Frontend (@roleready/web)
# Build context: repository root (docker build -f infra/docker/web.Dockerfile .)

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/

RUN npm ci --workspace=@roleready/shared --workspace=@roleready/web --include-workspace-root

COPY packages/shared/ packages/shared/
COPY apps/web/ apps/web/

RUN npm run build -w @roleready/shared \
 && npm run build -w @roleready/web

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY infra/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
