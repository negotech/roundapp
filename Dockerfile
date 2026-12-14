FROM node:24-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=3000
ENV DATABASE_PATH=/app/data/roundup.sqlite
EXPOSE 3000
VOLUME ["/app/data"]

CMD ["npm", "start"]
