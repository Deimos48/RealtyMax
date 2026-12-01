FROM node:22-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY --chown=node:node src ./src
COPY --chown=node:node sql ./sql
COPY --chown=node:node test ./test

USER node
EXPOSE 4003
CMD ["node", "src/server.js"]
