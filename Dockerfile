# syntax=docker/dockerfile:1
# Aucune dépendance npm : Node 24 fournit HTTP, SQLite (node:sqlite), crypto et le lanceur de tests.

# Étape 1 : tests (la construction échoue si un test échoue).
FROM node:24.22.0-bookworm-slim AS test
WORKDIR /app
ENV NODE_OPTIONS=--disable-warning=ExperimentalWarning
COPY . .
RUN node --test "tests/*.test.js" && touch /app/.tests-ok

# Étape 2 : image d'exécution.
FROM node:24.22.0-bookworm-slim
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data \
    NODE_OPTIONS="--disable-warning=ExperimentalWarning --max-old-space-size=64"
WORKDIR /app
COPY --from=test /app/.tests-ok ./
COPY package.json ./
COPY server ./server
COPY public ./public
USER 1001:100
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server/index.js"]
