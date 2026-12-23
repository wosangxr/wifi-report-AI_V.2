FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production PORT=8080

COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir data && chown node:node data

EXPOSE 8080
USER node
CMD ["node", "server.js"]
