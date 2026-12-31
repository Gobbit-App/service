FROM node:22-slim

WORKDIR /app

# Copy workspace configuration and root files for layer caching
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./

# Copy workspace package.json files
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/api-client/package.json packages/api-client/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY e2e/package.json e2e/

# Install dependencies. COREPACK_HOME outside root's home so the `node` user finds the
# prepared pnpm instead of downloading it on every container start.
ENV COREPACK_HOME=/opt/corepack
RUN corepack enable && corepack prepare pnpm@11.15.0 --activate && pnpm install --frozen-lockfile

# Copy source code
COPY packages/ packages/
COPY apps/api/ apps/api/

# Set environment. GIT_SHA (passed by CI) is reported by /health so smoke waits for this build.
ARG GIT_SHA=
ENV NODE_ENV=production
ENV GIT_SHA=${GIT_SHA}

# Expose port
EXPOSE 3000

# Healthcheck
HEALTHCHECK --start-period=60s CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Use non-root user
RUN chown -R node:node /app /opt/corepack
USER node

# Entrypoint
ENTRYPOINT ["sh", "apps/api/docker-entrypoint.sh"]
