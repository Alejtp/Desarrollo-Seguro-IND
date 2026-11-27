# Imagen del backend (Node + Express). Se construye desde la raíz del repo:
#   docker build -f backend/Dockerfile .
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY backend/src ./src
COPY db/migraciones ./migraciones
# Versión publicada (commit de Git), expuesta en /api/version
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
# Ejecutar sin privilegios de root
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
CMD ["node", "src/index.js"]
