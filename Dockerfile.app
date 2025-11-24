# Base image
FROM oven/bun:1.2.18

WORKDIR /app

ARG BUILD_ENV

RUN apt-get update -y && apt-get install -y openssl

COPY package.json bun.lock ./
COPY packages/admin-fe/package.json ./packages/admin-fe/
COPY packages/be/package.json ./packages/be/

RUN bun install --frozen-lockfile

RUN if [ "$BUILD_ENV" = "dev-wsl" ]; then \
    bun add -g nodemon; \
    fi

# Install Prisma CLI as a dependency
RUN bun add -g @prisma/client @prisma/cli

COPY packages/admin-fe/ ./packages/admin-fe/
COPY packages/be/ ./packages/be/

RUN mkdir -p /app/certs

RUN cd ./packages/be && bunx prisma generate

RUN echo "#!/bin/sh\ncd ./packages/be && bunx prisma migrate deploy\nbun run ${BUILD_ENV}" > /entrypoint.sh
RUN chmod +x /entrypoint.sh

CMD ["/entrypoint.sh"]

# CMD ["sleep", "infinity"]