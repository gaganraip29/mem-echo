FROM node:22-bookworm-slim
WORKDIR /app

# Fast, reliable build: nothing large is downloaded here. bzip2 lets the server unpack the speech
# model it fetches in the background after start (see server/models.mjs).
RUN apt-get update && apt-get install -y --no-install-recommends bzip2 ca-certificates  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY index.html family.html ./
COPY src ./src

# Speech models (same as the Echo Notes Android app) are fetched into the data volume after start.
# ASR_MODEL=standard (Parakeet-TDT 110M, ~100 MB, fast) or best (Parakeet-TDT 0.6B v2, ~460 MB).
# ASR_AUTO_DOWNLOAD=0 keeps the browser's recogniser only.
ENV PORT=8080 DATA_DIR=/data MODELS_DIR=/data/models ASR_MODEL=standard
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/server.mjs"]
