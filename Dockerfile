FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=4173 \
    HOST=0.0.0.0 \
    KLINIK_PUBLIC=1 \
    KLINIK_DATA_DIR=/data \
    KLINIK_COOKIE_SECURE=1 \
    KLINIK_TRUST_PROXY=1

WORKDIR /app

RUN apk add --no-cache su-exec

COPY package.json server.mjs docker-entrypoint.sh ./
COPY server ./server
COPY shared ./shared
COPY public ./public

RUN cp docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh && \
    chmod +x /usr/local/bin/docker-entrypoint.sh && \
    mkdir -p /data && chown -R node:node /app /data

VOLUME ["/data"]
EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4173)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.mjs", "--no-open"]
