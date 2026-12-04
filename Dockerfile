FROM node:22-alpine

WORKDIR /app

COPY package.json server.js ./
COPY data ./data
COPY public ./public

RUN mkdir -p /app/storage

ENV NODE_ENV=production
ENV PORT=7860
ENV STATE_DIR=/app/storage

EXPOSE 7860

CMD ["node", "server.js"]
