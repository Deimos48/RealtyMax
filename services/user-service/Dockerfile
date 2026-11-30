FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev --no-audit --no-fund; \
    else npm install --omit=dev --no-audit --no-fund; fi

COPY --chown=node:node src ./src
COPY --chown=node:node sql ./sql
COPY --chown=node:node test ./test

USER node
EXPOSE 4001
CMD ["node", "src/server.js"]
