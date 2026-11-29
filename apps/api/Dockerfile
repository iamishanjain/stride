# syntax=docker/dockerfile:1.7
# Build from the repository root:  docker build -f apps/api/Dockerfile -t stride-api .
# (Written but not yet built in CI; first real build happens in Phase 1. See docs/security/accepted-risks.md.)

FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /repo

# 1. Keep only the workspaces the API needs, so the mobile app's dependencies never enter this image.
FROM base AS pruner
RUN npm install --global turbo@^2
COPY . .
RUN turbo prune @stride/api --docker

# 2. Install and build.
FROM base AS build
COPY --from=pruner /repo/out/json/ .
RUN npm ci
COPY --from=pruner /repo/out/full/ .
RUN npm run build --workspace @stride/api
RUN npm prune --omit=dev

# 3. Runtime: no shell scripts, no build tools, non-root, one process.
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /repo/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
COPY --from=build --chown=node:node /repo/apps/api/prisma ./prisma
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Run with a read-only root filesystem and no extra capabilities: --read-only --cap-drop ALL
CMD ["node", "dist/main.js"]
