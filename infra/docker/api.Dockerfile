# Multi-stage production Dockerfile for RoleReady API (@roleready/api)
# Build context: repository root (docker build -f infra/docker/api.Dockerfile .)

FROM node:22-alpine AS builder
RUN apk add --no-cache openssl
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/role-engine/package.json packages/role-engine/
COPY packages/resume-engine/package.json packages/resume-engine/
COPY packages/assessment-engine/package.json packages/assessment-engine/
COPY packages/technical-analyzer/package.json packages/technical-analyzer/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci

COPY packages/ packages/
COPY apps/api/ apps/api/
COPY database/prisma/ database/prisma/

RUN npx prisma generate --schema database/prisma/schema.prisma
RUN npm run build -w @roleready/shared \
 && npm run build -w @roleready/role-engine \
 && npm run build -w @roleready/resume-engine \
 && npm run build -w @roleready/assessment-engine \
 && npm run build -w @roleready/technical-analyzer \
 && npm run build -w @roleready/api

FROM node:22-alpine AS runtime
RUN apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/role-engine/package.json packages/role-engine/
COPY packages/resume-engine/package.json packages/resume-engine/
COPY packages/assessment-engine/package.json packages/assessment-engine/
COPY packages/technical-analyzer/package.json packages/technical-analyzer/
COPY apps/api/package.json apps/api/

# Install production dependencies, purge npm download cache, and prune Prisma CLI/build-only
# tooling (runtime only imports @prisma/client + generated .prisma/client).
RUN npm ci --omit=dev \
 && npm cache clean --force \
 && rm -rf /root/.npm \
      /app/node_modules/prisma \
      /app/node_modules/@prisma/config \
      /app/node_modules/@prisma/engines \
      /app/node_modules/effect \
      /app/node_modules/fast-check \
      /app/node_modules/c12 \
      /app/node_modules/deepmerge-ts \
      /app/node_modules/typescript \
      /app/node_modules/consola

# Copy generated Prisma Client + compiled workspace artifacts + versioned role/skill data
COPY --from=builder /app/node_modules/.prisma /app/node_modules/.prisma
COPY --from=builder /app/packages/shared/dist /app/packages/shared/dist
COPY --from=builder /app/packages/role-engine/dist /app/packages/role-engine/dist
COPY --from=builder /app/packages/resume-engine/dist /app/packages/resume-engine/dist
COPY --from=builder /app/packages/assessment-engine/dist /app/packages/assessment-engine/dist
COPY --from=builder /app/packages/technical-analyzer/dist /app/packages/technical-analyzer/dist
COPY --from=builder /app/apps/api/dist /app/apps/api/dist
COPY data/roles/ /app/data/roles/
COPY data/skills/ /app/data/skills/

RUN mkdir -p /app/data/uploads && chown -R node:node /app/data/uploads

USER node
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/v1/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/api/dist/index.js"]
