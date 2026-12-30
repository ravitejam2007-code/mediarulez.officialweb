FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3-pip iptables \
  && pip install --break-system-packages "yt-dlp[default]" \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN npm ci && npm run build && chmod +x docker-entrypoint.sh
ENV HOST=0.0.0.0
ENV PORT=8787
EXPOSE 8787
# Entrypoint drops egress to private ranges (SSRF via redirects); needs --cap-add=NET_ADMIN
ENTRYPOINT ["/app/docker-entrypoint.sh"]
CMD ["node", "apps/server/server.mjs"]
