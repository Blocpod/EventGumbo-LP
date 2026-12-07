FROM node:24.22.3-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data SEED_DEMO=false PAYMENTS_ENABLED=false
WORKDIR /app
COPY --chown=node:node package.json package-lock.json server.js index.html app.html privacy.html terms.html styles.css app.css script.js app.js favicon.svg robots.txt ./
COPY --chown=node:node lib ./lib
COPY --chown=node:node assets ./assets
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
