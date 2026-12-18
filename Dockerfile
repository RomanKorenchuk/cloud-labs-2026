FROM node:24.11.0-bookworm-slim
WORKDIR /srv
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
ADD https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /srv/rds.pem
RUN chmod 444 /srv/rds.pem
COPY app/ ./app/
USER node
EXPOSE 8080
CMD ["node","app/server.mjs"]
