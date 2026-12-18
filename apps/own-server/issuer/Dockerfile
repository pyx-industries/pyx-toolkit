# Nothing in here is made for one kind of chip, so the same file builds on an Apple chip (arm64) and on amd64.
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages ./packages
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force && rm -rf packages && mkdir /data && chown node:node /data
COPY src ./src
COPY public ./public
COPY templates ./templates
USER node
ENV NODE_ENV=production PORT=4200 DB_PATH=/data/issuer.db
VOLUME /data
EXPOSE 4200
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||4200)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--disable-warning=ExperimentalWarning", "src/main.js"]
