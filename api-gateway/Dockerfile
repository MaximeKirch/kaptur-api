FROM node:20-alpine
RUN apk add --no-cache openssl libc6-compat ffmpeg

WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npx prisma generate

RUN chmod +x start.sh
CMD ["./start.sh"]
